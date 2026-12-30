"""Build freestanding ARMv7-M Thumb firmware with Clang and LLD."""
from functools import lru_cache
from importlib.util import find_spec
from pathlib import Path
from threading import Lock
from time import monotonic
import posixpath
import re
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
_zig_package = find_spec('ziglang')
ZIG = Path(_zig_package.origin).parent / 'zig' if _zig_package else None

HEADERS = {
    'lab.h': (HERE / 'lab.h').read_text(),
    'stdint.h': """
#ifndef PINLAB_STDINT
#define PINLAB_STDINT
typedef signed char int8_t;
typedef unsigned char uint8_t;
typedef short int16_t;
typedef unsigned short uint16_t;
typedef int int32_t;
typedef unsigned int uint32_t;
typedef long long int64_t;
typedef unsigned long long uint64_t;
typedef int intptr_t;
typedef unsigned int uintptr_t;
#define UINT8_MAX 255U
#define UINT16_MAX 65535U
#define UINT32_MAX 4294967295U
#define UINT64_MAX 18446744073709551615ULL
#define INT8_MAX 127
#define INT8_MIN (-INT8_MAX - 1)
#define INT16_MAX 32767
#define INT16_MIN (-INT16_MAX - 1)
#define INT32_MAX 2147483647
#define INT32_MIN (-INT32_MAX - 1)
#define INT64_MAX 9223372036854775807LL
#define INT64_MIN (-INT64_MAX - 1)
#endif
""",
    'stddef.h': """
#ifndef PINLAB_STDDEF
#define PINLAB_STDDEF
typedef unsigned int size_t;
typedef int ptrdiff_t;
#define NULL ((void *)0)
#define offsetof(type, member) __builtin_offsetof(type, member)
#endif
""",
    'stdbool.h': """
#ifndef PINLAB_STDBOOL
#define PINLAB_STDBOOL
#define bool _Bool
#define true 1
#define false 0
#endif
""",
}
INCLUDE = re.compile(r'^\s*#\s*include\s*[<"]([^>"]+\.h)[>"](.*)$')
HAL_DIR = HERE / 'hal'
HAL_DRIVER = Path('Drivers/STM32F1xx_HAL_Driver')
CMSIS_DEVICE = Path('Drivers/CMSIS/Device/ST/STM32F1xx')
HAL_HEADERS = {h.name for h in (HAL_DIR / HAL_DRIVER / 'Inc').glob('*.h')}
HAL_HEADERS.update(h.name for h in (HAL_DIR / CMSIS_DEVICE / 'Include').glob('*.h'))
HAL_HEADERS.update(h.name for h in (HAL_DIR / 'Drivers/CMSIS/Include').glob('*.h'))
HAL_HEADERS.update(('main.h', 'stm32f1xx_hal_conf.h'))
HAL_FLAGS = [
    '-fgnuc-version=4.2.1', '-msoft-float', '-mfloat-abi', 'soft', '-target-feature', '+soft-float',
    '-DSTM32F103xB', '-DUSE_HAL_DRIVER',
]


def is_hal(source):
    source = source.removeprefix('\ufeff')
    return any(m and m[1] in HAL_HEADERS for m in map(INCLUDE.match, source.splitlines()))


def uses_lab_header(source):
    source = source.removeprefix('\ufeff')
    return any(m and m[1] == 'lab.h' for m in map(INCLUDE.match, source.splitlines()))


class BuildError(Exception):
    """Diagnostics that can be shown to the firmware author."""


def _validate_text(source, filename):
    if not isinstance(source, str) or '\0' in source or len(source) > 131072:
        raise BuildError(f'{filename} must be C text of at most 128 KiB.')
    try:
        count = len(source.encode('utf-8'))
    except UnicodeEncodeError as exc:
        raise BuildError(f'{filename} is not valid UTF-8.') from exc
    if count > 131072:
        raise BuildError(f'{filename} exceeds 128 KiB.')
    return count


def validate_project(source, files=None):
    """Validate virtual project paths. User-provided filenames never reach the host FS."""
    total = _validate_text(source, 'main.c')
    if files is None:
        return
    if not isinstance(files, dict) or len(files) > 63:
        raise BuildError('A source project can contain up to 64 files including main.c.')
    names = set()
    units = 1
    reserved = (
        (HAL_HEADERS - {'main.h'}) | set(HEADERS) |
        {'main.c', 'startup.c', 'memory.c', 'system_stm32f1xx.c', 'sysmem.c', 'syscalls.c'}
    )
    for name, text in files.items():
        if (not isinstance(name, str) or len(name) > 200 or
                not name.endswith(('.c', '.h')) or
                any(part in ('', '.', '..') or not re.fullmatch(r'[A-Za-z0-9._+() @-]+', part)
                    for part in name.split('/'))):
            raise BuildError('Expected relative C or header filenames of at most 200 characters.')
        key = name.lower()
        if key in names or key.startswith('drivers/') or posixpath.basename(key) in reserved:
            raise BuildError(f'Duplicate or reserved project file: {name}')
        names.add(key)
        units += int(name.endswith('.c'))
        if units > 24:
            raise BuildError('A source project can contain up to 24 C files including main.c.')
        total += _validate_text(text, name)
        if total > 524288:
            raise BuildError('Combined sources and headers must fit in 512 KiB.')


def _expand(source, filename, files=None):
    """Expand literal includes against a bounded in-memory source tree.

    The caller validates all filenames before expanding. Quoted includes look
    beside the current file first, then in conventional CubeMX include folders.
    Clang receives a single translation unit on stdin and cannot open files.
    """
    files = files or {}
    active = set()
    once = set()
    included_hal = False
    headers = 0
    buf = bytearray()

    def append(text):
        buf.extend(text.encode('utf-8'))
        if len(buf) > 2 * 1024 * 1024:
            raise BuildError(f'{filename}: expanded headers exceed 2 MiB.')

    def resolve(name, header):
        if header.startswith('/') or not header.endswith('.h'):
            return None
        local = 'Core/Src' if name == 'main.c' else posixpath.dirname(name)
        for directory in (local, 'Core/Inc', 'Inc', '', 'Core/Src', 'Src'):
            candidate = posixpath.normpath(posixpath.join(directory, header))
            if candidate in files:
                return candidate
        return None

    def visit(text, name):
        nonlocal included_hal, headers
        if name in once:
            return
        if name in active:
            # Conventional guards break cycles in generated main.h / gpio.h.
            if re.search(r'(?m)^[ \t]*#\s*ifndef\s+([A-Za-z_]\w*)[ \t\r]*\n\s*#\s*define\s+\1\b', text):
                return
            raise BuildError(f'{name}: recursive header inclusion. Add an include guard.')
        if len(active) >= 24:
            raise BuildError(f'{name}: include nesting exceeds 24 levels.')
        active.add(name)
        append(f'#line 1 "{name}"\n')
        for n, line in enumerate(text.removeprefix('\ufeff').replace('\r\n', '\n').split('\n'), 1):
            m = INCLUDE.match(line)
            if not m:
                if re.match(r'^\s*#\s*pragma\s+once\b', line):
                    once.add(name)
                    append('\n')
                else:
                    append(line + '\n')
                continue
            headers += 1
            if headers > 256:
                raise BuildError(f'{filename}: too many nested or repeated includes.')
            header = m[1]
            path = resolve(name, header)
            if path:
                visit(files[path], path)
            elif header in HAL_HEADERS:
                if not included_hal:
                    append(_hal_files()[0])
                    included_hal = True
            elif header in HEADERS:
                visit(HEADERS[header], header)
            else:
                # Any unknown, macro-based or disabled include is handled by
                # Clang's own preprocessor under the no-file-access filter.
                append(line + '\n')
                continue
            append(f'#line {n+1} "{name}"{m[2]}\n')
        active.remove(name)

    visit(source, filename)
    return bytes(buf)


@lru_cache(maxsize=1)
def _hal_files():
    """Compile the pinned ST sources once. Only these files use normal includes."""
    with tempfile.TemporaryDirectory() as path:
        root = Path(path)
        for name in ('stdint.h', 'stddef.h', 'stdbool.h'):
            (root / name).write_text(HEADERS[name])
        args = [
            str(ZIG), '-cc1', '-triple', 'thumbv7m-none-unknown-eabi', '-target-cpu', 'cortex-m3',
            *HAL_FLAGS, '-ffreestanding', '-nostdsysteminc', '-nobuiltininc', '-std=gnu11',
            '-fno-signed-char', '-ffunction-sections', '-fdata-sections', '-mrelocation-model', 'static',
            '-I' + path, '-ICore/Inc', '-I' + str(HAL_DRIVER / 'Inc'), '-IDrivers/CMSIS/Include',
            '-I' + str(CMSIS_DEVICE / 'Include'), '-Os',
        ]

        def trusted(*flags, data=b''):
            proc = subprocess.run([*args, *flags], cwd=HAL_DIR, env={}, input=data,
                                  capture_output=True, timeout=15)
            if proc.returncode:
                raise BuildError('Unable to build STM32 HAL. ' + proc.stderr[:2500].decode(errors='replace'))
            return proc.stdout

        # Preserve the declarations and macros, without duplicating compiler builtins.
        text = trusted('-E', '-dD', '-x', 'c', '-', data=b'#include "main.h"\n').decode()
        text = text.split('# 1 "<stdin>" 2\n', 1)[1].replace(path + '/', '')
        sources = [Path('Core/Src/startup.c'), Path('Core/Src/memory.c'),
                   CMSIS_DEVICE / 'Source/Templates/system_stm32f1xx.c']
        sources.extend(sorted(p.relative_to(HAL_DIR) for p in (HAL_DIR / HAL_DRIVER / 'Src').glob('*.c')))
        objects = {src.stem + '.o': trusted('-emit-obj', '-o', '-', str(src)) for src in sources}
        return text, objects


def _run(args, data, path):
    with tempfile.TemporaryFile(dir=path) as output, tempfile.TemporaryFile(dir=path) as errors:
        try:
            proc = subprocess.run(
                [sys.executable, '-IS', str(HERE / 'guard.py'), str(ZIG), *args],
                input=data, stdout=output, stderr=errors, cwd=path, env={}, timeout=5,
            )
        except subprocess.TimeoutExpired as exc:
            raise BuildError('Build timed out. Try simplifying your program.') from exc
        errors.seek(0)
        diagnostics = errors.read(8192).decode('utf-8', 'replace').replace(str(path) + '/', '')
        if proc.returncode:
            if 'libseccomp' in diagnostics or 'seccomp_' in diagnostics:
                raise BuildError('Compiler isolation requires Linux with libseccomp2.')
            if proc.returncode < 0:
                raise BuildError('Build failed. Check source, assembly and memory limits.')
            raise BuildError(diagnostics.strip() or 'Build failed.')
        output.seek(0)
        return output.read(), diagnostics


def _object(source, filename, path, hal=False, files=None):
    return _run([
        '-cc1', '-triple', 'thumbv7m-none-unknown-eabi', '-target-cpu', 'cortex-m3',
        '-mrelocation-model', 'static', '-ffreestanding', '-nostdsysteminc', '-nobuiltininc', '-std=gnu11',
        '-fno-signed-char', '-ffunction-sections', '-fdata-sections', '-Wall',
        *(HAL_FLAGS if hal else []),
        '-ferror-limit', '6', '-debug-info-kind=line-tables-only', '-dwarf-version=4',
        '-fdebug-compilation-dir=.', '-Os' if filename == 'startup.c' else '-O0',
        '-emit-obj', '-o', '-', '-x', 'c', '-',
    ], _expand(source, filename, files), path)


@lru_cache(maxsize=1)
def _startup():
    with tempfile.TemporaryDirectory() as path:
        return _object((HERE / 'startup.c').read_text(), 'startup.c', path)[0]


_runtime_lock = Lock()


@lru_cache(maxsize=1)
def _compiler_rt():
    """Build the trusted arithmetic helpers once, when a program needs them.

    No student files, flags or environment variables enter this separate build.
    Zig writes its intermediate files and both caches into a fresh temp directory.
    """
    with tempfile.TemporaryDirectory() as path:
        root = Path(path)
        env = {
            'ZIG_LOCAL_CACHE_DIR': str(root / 'local'),
            'ZIG_GLOBAL_CACHE_DIR': str(root / 'global'),
        }
        try:
            subprocess.run([
                str(ZIG), 'build-obj', str(ZIG.parent / 'lib' / 'compiler_rt.zig'),
                '-target', 'thumb-freestanding-eabi', '-mcpu', 'cortex_m3',
                '-O', 'ReleaseSmall', '-femit-bin=compiler_rt.o', '-fno-compiler-rt',
                '-ffunction-sections', '-fdata-sections',
            ], check=True, timeout=60, cwd=path, env=env, stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            raise BuildError('Unable to build ARM arithmetic helpers. Check the Zig installation.') from exc
        return (root / 'compiler_rt.o').read_bytes()


def compile_firmware(source, files=None):
    if ZIG is None:
        raise BuildError('The native Zig compiler is not available.')
    validate_project(source, files)
    source = source.removeprefix('\ufeff')
    units = [('main.c', source)]
    if files:
        units.extend(sorted((name, data) for name, data in files.items() if name.endswith('.c')))
    # An explicit project (even with no extra source files) uses the hardware
    # reset handler. Never export the simulator service calls from lab.h.
    hal = files is not None or is_hal(source)
    if hal and any(uses_lab_header(text) for text in [source, *(files or {}).values()]):
        raise BuildError("Choose either STM32 HAL or lab.h. The two headers define different registers.")
    support = _hal_files()[1] if hal else {'startup.o': _startup()}
    with tempfile.TemporaryDirectory() as path:
        root = Path(path)
        # Keep student filenames out of process arguments and file operations.
        # Only numeric object names and the fixed startup/driver paths appear.
        objects = []
        diagnostics = ''
        need_runtime = False
        total = 0
        deadline = monotonic() + 20
        for i, (filename, code) in enumerate(units):
            if monotonic() > deadline:
                raise BuildError('Project compilation timed out.')
            data, warnings = _object(code, filename, path, hal, files)
            total += len(data)
            if total > 8 * 1024 * 1024:
                raise BuildError('Combined C objects exceed 8 MiB.')
            diagnostics = (diagnostics + warnings)[:8192]
            need_runtime |= bool(re.search(rb'__aeabi_(?!mem)', data))
            name = 'main.o' if not i else f'unit{i}.o'
            (root / name).write_bytes(data)
            objects.append(name)
        for name, blob in support.items():
            (root / name).write_bytes(blob)
        if need_runtime:
            with _runtime_lock:
                (root / 'compiler_rt.o').write_bytes(_compiler_rt())
            objects.append('compiler_rt.o')
        script = HAL_DIR / 'STM32F103C8.ld' if hal else HERE / 'memory.ld'
        _, more = _run([
            'ld.lld', '--threads=1', '--gc-sections', '--no-dependent-libraries',
            '-z', 'max-page-size=4096', '-T', str(script), *support,
            *objects, '-o', 'main.elf',
        ], b'', path)
        return (root / 'main.elf').read_bytes(), (diagnostics + more).strip()
