"""Read CubeMX source projects as data, and export a CubeIDE-compatible ZIP.

Never extract files or evaluate a project's build commands, scripts, XML or
linker settings. Only the application's C and header text enters the simulator.
"""
from io import BytesIO
from pathlib import PurePosixPath
import re
import stat
import struct
import unicodedata
from zipfile import BadZipFile, ZipFile, ZIP_DEFLATED, ZIP_STORED
import zlib

from .board_project import export_project
from .compiler import BuildError, HAL_HEADERS, HEADERS, validate_project, uses_lab_header

MAX_UPLOAD = 16 * 1024 * 1024
MAX_EXPANDED = 64 * 1024 * 1024
MAX_MEMBERS = 4096
MAX_IOC = 512 * 1024

# Strip only artifacts and workspace caches. Keep project-local IDE settings,
# driver packages, linker files and all other original resources on re-export.
_BUILD_DIRS = {'.metadata', '.git', '.svn', '__macosx', '.cache', 'debug', 'release',
               'build', 'cmakefiles', '.pio'}
_ARTIFACTS = {'.o', '.d', '.su', '.elf', '.map', '.lst', '.hex', '.bin', '.srec', '.cyclo'}
_VENDOR_DIRS = {'drivers', 'cmsis', 'middlewares', 'middleware', 'startup', 'bsp',
                'examples', 'templates', 'documentation', 'utilities', 'tests', 'test'}
_RESERVED = (HAL_HEADERS - {'main.h'}) | set(HEADERS) | {
    'startup.c', 'memory.c', 'syscalls.c', 'sysmem.c', 'system_stm32f1xx.c',
    'system_stm32f1xx.h', 'core_cm3.h',
}
_WINDOWS_DEVICE = re.compile(r'(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?', re.I)
_PIN = re.compile(r'^(P[A-K](?:1[0-5]|[0-9]))(?:[- (][^.]*)?\.(Signal|GPIO_Label)$')


def _check_path(info):
    name = info.orig_filename
    parts = name.removesuffix('/').split('/')
    if (len(name) > 512 or name != info.filename or len(parts) > 40 or
            re.search(r'[\x00-\x1f\x7f\\:*?"<>|]', name) or
            any(not p or p.endswith(('.', ' ')) or _WINDOWS_DEVICE.fullmatch(p) for p in parts)):
        raise ValueError('Unsafe ZIP path. Use relative project paths without traversal or drive names.')
    mode = stat.S_IFMT(info.external_attr >> 16)
    if mode not in (0, stat.S_IFREG, stat.S_IFDIR) or (mode == stat.S_IFDIR and not info.is_dir()):
        raise ValueError('ZIP links and special files are unsupported.')
    if info.flag_bits & 1 or info.compress_type not in (ZIP_STORED, ZIP_DEFLATED):
        raise ValueError('Use an unencrypted ZIP with store or deflate compression.')
    return unicodedata.normalize('NFC', name.rstrip('/')).casefold()


def _artifact(name):
    p = PurePosixPath(name.lower())
    return (any(d in _BUILD_DIRS or d.startswith('cmake-build-') for d in p.parts[:-1]) or
            p.suffix in _ARTIFACTS or p.name == '.ds_store')


def _read_archive(data):
    # Bound central-directory allocation before zipfile instantiates each member.
    end = data.rfind(b'PK\x05\x06', -65557)
    if end < 0 or len(data) - end < 22:
        raise ValueError('Incomplete project ZIP.')
    _, disk, start, count, total, size, offset, comment = struct.unpack_from('<4s4H2LH', data, end)
    if disk or start or count != total or offset + size != end or end + 22 + comment != len(data):
        raise ValueError('Use a single ordinary project ZIP.')
    if total > MAX_MEMBERS or size > 2 * 1024 * 1024:
        raise ValueError('Too many files or too much metadata in the ZIP.')
    files = {}
    try:
        with ZipFile(BytesIO(data)) as archive:
            items = archive.infolist()
            if len(items) != total or sum(i.file_size for i in items) > MAX_EXPANDED:
                raise ValueError('The ZIP must expand to at most 64 MiB.')
            seen, parents = set(), set()
            for item in items:
                key = _check_path(item)
                if key in seen or (key in parents and not item.is_dir()):
                    raise ValueError('Duplicate or conflicting paths in the ZIP.')
                seen.add(key)
                parents.update(str(p) for p in PurePosixPath(key).parents)
                if item.is_dir():
                    continue
                if _artifact(item.filename):
                    continue
                raw = archive.read(item)
                if len(raw) != item.file_size:
                    raise ValueError('Truncated ZIP member.')
                if key.endswith(('.project', '.cproject', '.launch', '.xml')):
                    # IDE metadata is opaque. Avoid forwarding XML entities even
                    # when a UTF-16 document is supplied instead of the usual UTF-8.
                    if re.search(br'<!\s*(DOCTYPE|ENTITY)\b', raw.replace(b'\0', b''), re.I):
                        raise ValueError('XML declarations for DTDs or entities are unsupported.')
                files[item.filename] = raw
            if any(unicodedata.normalize('NFC', n).casefold() in parents for n in files):
                raise ValueError('Conflicting file and directory names in the ZIP.')
    except (BadZipFile, EOFError, RuntimeError, zlib.error, struct.error, NotImplementedError) as exc:
        raise ValueError('Damaged or unsupported project ZIP.') from exc
    return files


def _text(raw, name, limit):
    if len(raw) > limit or b'\0' in raw:
        raise ValueError(f'{name} must be a text file of at most {limit // 1024} KiB.')
    try:
        return raw.decode('utf-8-sig').replace('\r\n', '\n')
    except UnicodeError as exc:
        raise ValueError(f'Save {name} as UTF-8 before importing.') from exc


def _parse_ioc(raw, fallback, standalone):
    text = _text(raw, '.ioc', MAX_IOC)
    fields, pins, labels, warnings = {}, {}, {}, []
    for line in text.splitlines():
        key, sep, value = line.partition('=')
        key, value = key.strip(), value.strip()
        if not sep or not key or key.startswith(('#', '!')):
            continue
        if key.startswith(('ProjectManager.', 'Mcu.')):
            fields[key] = value
        match = _PIN.match(key)
        if match:
            dest = pins if match[2] == 'Signal' else labels
            dest[match[1]] = value
    if not fields and not pins:
        raise ValueError('Expected a CubeMX .ioc file or a ZIP containing one STM32 project.')
    mcu = (fields.get('Mcu.CPN') or fields.get('Mcu.UserName') or fields.get('Mcu.Name') or '')
    family = fields.get('Mcu.Family', '')
    if ((mcu and not mcu.upper().startswith(('STM32F103C8', 'STM32F103C(8-B)'))) or
            (family and family.upper() != 'STM32F1')):
        message = 'PinLab targets STM32F103C8. This .ioc specifies ' + (mcu or family)[:80] + '.'
        if not standalone:
            raise ValueError(message)
        warnings.append(message)
    elif not mcu:
        warnings.append('Verify the MCU. The .ioc does not identify a specific STM32F103C8.')
    if standalone:
        warnings.append('This is a pin configuration. Generate C code in STM32CubeMX and import the project ZIP to run it.')
    return dict(name=(fields.get('ProjectManager.ProjectName') or fallback)[:120],
                mcu=mcu or family, ioc=text, pins=pins, labels=labels, warnings=warnings)


def _app_path(name):
    parts = PurePosixPath(name.lower()).parts
    if any(d in _VENDOR_DIRS or d.startswith('.') for d in parts[:-1]):
        return False
    base = parts[-1]
    if base in _RESERVED or base.endswith('conf.h') or base.startswith(('startup_', 'system_stm32')):
        return False
    if base.startswith(('stm32f1xx_hal', 'stm32f1xx_ll')):
        return base in ('stm32f1xx_hal_msp.c', 'stm32f1xx_hal_timebase_tim.c')
    return name.endswith(('.c', '.h'))


def _validate(source, files):
    try:
        validate_project(source, files)
    except BuildError as exc:
        raise ValueError(str(exc)) from exc


def _inspect(entries):
    mains = [p for p in entries if p.split('/')[-1] == 'main.c' and _app_path(p)]
    iocs = [p for p in entries if p.lower().endswith('.ioc')]
    if len(mains) > 1 or len(iocs) > 1:
        raise ValueError('Please ZIP one project at a time with a single main.c and at most one .ioc.')
    if not mains:
        if iocs:
            return _standalone(entries[iocs[0]], PurePosixPath(iocs[0]).stem), ''
        raise ValueError('No application main.c or .ioc found in the ZIP.')

    main = mains[0]
    # Accept both Core/{Src,Inc} and the older {Src,Inc} layout, even
    # inside one or more wrapping folders created by the ZIP tool.
    rel_main = re.search(r'(?i)(?:^|/)((?:Core/)?(?:Src/)?main\.c)$', main)[1]
    prefix = main[:-len(rel_main)]
    project = {p[len(prefix):]: data for p, data in entries.items() if p.startswith(prefix)}
    ide = any(p.endswith(('.project', '.cproject')) for p in project)
    name = prefix.rstrip('/').split('/')[-1] or 'BluePill'
    if iocs:
        meta = _parse_ioc(entries[iocs[0]], PurePosixPath(iocs[0]).stem, False)
    else:
        meta = dict(name=name, mcu='', ioc='', pins={}, labels={}, warnings=[
            'No .ioc supplied. Verify this project targets STM32F103C8 with 64 KiB flash and 20 KiB RAM.'
        ])
    if any(p.lower().endswith(('.cpp', '.cxx', '.cc')) for p in project):
        meta['warnings'].append('C++ files are preserved on export. PinLab compiles C only.')
    if any('middlewares/' in p.lower() for p in project):
        meta['warnings'].append('Middleware is excluded from simulation. Calls to it may require replacement.')
    meta['warnings'].append('Simulation uses PinLab startup, CMSIS and HAL. Project build scripts and IDE flags are ignored.')
    source = _text(entries[main], rel_main, 128 * 1024)
    if not source.strip():
        raise ValueError('The application main.c is empty.')
    files = {}
    for path, data in project.items():
        if path != rel_main and _app_path(path):
            if len(files) >= 63:
                raise ValueError('A source project can contain up to 64 files including main.c.')
            files[path] = _text(data, path, 128 * 1024)
    _validate(source, files)
    return dict(**meta, main=rel_main, source=source, files=files,
                projectType='CubeIDE' if ide else 'CubeMX' if iocs else 'C'), prefix


def _standalone(data, fallback):
    return dict(**_parse_ioc(data, fallback, True), main='', source='', files={}, projectType='IOC')


def _check_size(data):
    if not isinstance(data, bytes) or len(data) > MAX_UPLOAD:
        raise ValueError('Upload a .ioc or project ZIP of up to 16 MiB.')


def import_project(data: bytes) -> dict:
    """Return application sources plus a lightweight, read-only pin report."""
    _check_size(data)
    if not data.startswith(b'PK'):
        return _standalone(data, 'CubeMX')
    return _inspect(_read_archive(data))[0]


def _encode_change(raw, value):
    # Leave unchanged files byte-for-byte intact, including BOM and CRLF.
    if value.replace('\r\n', '\n') == _text(raw, 'Source', 128 * 1024):
        return raw
    if b'\r\n' in raw:
        value = value.replace('\r\n', '\n').replace('\n', '\r\n')
    return value.encode('utf-8-sig' if raw.startswith(b'\xef\xbb\xbf') else 'utf-8')


def export_cube(source, files=None, original=None) -> bytes:
    """Apply edits to original project files, or create a new CDT Makefile project."""
    _validate(source, files)
    if uses_lab_header(source):
        raise ValueError('The lab.h API is simulator-only. Open a HAL example for CubeIDE.')
    if not source.strip():
        raise ValueError('Generate C code in CubeMX before exporting a board project.')
    if original is not None:
        _check_size(original)
        entries = _read_archive(original)
        project, prefix = _inspect(entries)
        if not project['main']:
            raise ValueError('A .ioc alone has no C project. Generate code in STM32CubeMX first.')
        edits = dict(files or {})
        if edits.keys() - project['files'].keys():
            raise ValueError('Only existing application sources from this ZIP can be replaced.')
        _validate(source, {**project['files'], **edits})
        edits[project['main']] = source
        for path, text in edits.items():
            name = prefix + path
            entries[name] = _encode_change(entries[name], text)
    else:
        if files:
            raise ValueError('Include the original project ZIP to preserve additional files and build settings.')
        entries = _read_archive(export_project(source))
        entries.update({
            'BluePill/.project': _PROJECT,
            'BluePill/.cproject': _CPROJECT,
            'BluePill/CUBEIDE.md': _HOWTO,
        })
    return _pack(entries)


def _pack(entries):
    result = BytesIO()
    with ZipFile(result, 'w', compression=ZIP_DEFLATED) as out:
        for path, data in entries.items():
            out.writestr(path, data)
    return result.getvalue()


# A CDT external Makefile project. The explicit external builder uses the
# supplied Makefile in the project root and does not synthesize a replacement.
_PROJECT = """<?xml version="1.0" encoding="UTF-8"?>
<projectDescription>
  <name>BluePill</name>
  <comment>STM32F103C8 Arm Cortex-M3</comment>
  <projects/>
  <buildSpec>
    <buildCommand>
      <name>org.eclipse.cdt.managedbuilder.core.genmakebuilder</name>
      <triggers>clean,full,incremental,</triggers>
      <arguments/>
    </buildCommand>
    <buildCommand>
      <name>org.eclipse.cdt.managedbuilder.core.ScannerConfigBuilder</name>
      <triggers>full,incremental,</triggers>
      <arguments/>
    </buildCommand>
  </buildSpec>
  <natures>
    <nature>org.eclipse.cdt.core.cnature</nature>
    <nature>org.eclipse.cdt.managedbuilder.core.managedBuildNature</nature>
    <nature>org.eclipse.cdt.managedbuilder.core.ScannerConfigNature</nature>
  </natures>
</projectDescription>
"""

_CPROJECT = """<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<?fileVersion 4.0.0?>
<cproject storage_type_id="org.eclipse.cdt.core.XmlProjectDescriptionStorage">
  <storageModule moduleId="org.eclipse.cdt.core.settings">
    <cconfiguration id="pinlab.bluepill.arm">
      <storageModule buildSystemId="org.eclipse.cdt.managedbuilder.core.configurationDataProvider"
                     id="pinlab.bluepill.arm" moduleId="org.eclipse.cdt.core.settings" name="Default">
        <externalSettings/>
        <extensions>
          <extension id="org.eclipse.cdt.core.ELF" point="org.eclipse.cdt.core.BinaryParser"/>
          <extension id="org.eclipse.cdt.core.GmakeErrorParser" point="org.eclipse.cdt.core.ErrorParser"/>
          <extension id="org.eclipse.cdt.core.GCCErrorParser" point="org.eclipse.cdt.core.ErrorParser"/>
          <extension id="org.eclipse.cdt.core.GLDErrorParser" point="org.eclipse.cdt.core.ErrorParser"/>
        </extensions>
      </storageModule>
      <storageModule moduleId="cdtBuildSystem" version="4.0.0">
        <configuration artifactName="bluepill" artifactExtension="elf" id="pinlab.bluepill.arm"
                       name="Default" parent="org.eclipse.cdt.build.core.prefbase.cfg">
          <folderInfo id="pinlab.bluepill.arm.root" name="/" resourcePath="">
            <toolChain id="pinlab.bluepill.tools" name="Cross GCC"
                       superClass="cdt.managedbuild.toolchain.gnu.cross.base">
              <option id="pinlab.bluepill.prefix" superClass="cdt.managedbuild.option.gnu.cross.prefix"
                      value="arm-none-eabi-" valueType="string"/>
              <targetPlatform archList="all" binaryParser="org.eclipse.cdt.core.ELF"
                              id="pinlab.bluepill.target" isAbstract="false" osList="all"
                              superClass="cdt.managedbuild.targetPlatform.gnu.cross"/>
              <builder arguments="" buildPath="${workspace_loc:/BluePill}" cleanBuildTarget="clean"
                       command="make" id="pinlab.bluepill.make" incrementalBuildTarget="all"
                       managedBuildOn="false" name="GNU Make" superClass="cdt.managedbuild.builder.gnu.cross"/>
              <tool id="pinlab.bluepill.compiler" superClass="cdt.managedbuild.tool.gnu.cross.c.compiler">
                <option id="pinlab.bluepill.headers" superClass="gnu.c.compiler.option.include.paths"
                        valueType="includePath">
                  <listOptionValue builtIn="false" value="${workspace_loc:/BluePill/Core/Inc}"/>
                  <listOptionValue builtIn="false" value="${workspace_loc:/BluePill/Drivers/STM32F1xx_HAL_Driver/Inc}"/>
                  <listOptionValue builtIn="false" value="${workspace_loc:/BluePill/Drivers/CMSIS/Include}"/>
                  <listOptionValue builtIn="false" value="${workspace_loc:/BluePill/Drivers/CMSIS/Device/ST/STM32F1xx/Include}"/>
                </option>
                <option id="pinlab.bluepill.macros" superClass="gnu.c.compiler.option.preprocessor.def.symbols"
                        valueType="definedSymbols">
                  <listOptionValue builtIn="false" value="USE_HAL_DRIVER"/>
                  <listOptionValue builtIn="false" value="STM32F103xB"/>
                </option>
                <inputType id="pinlab.bluepill.c" superClass="cdt.managedbuild.tool.gnu.c.compiler.input"/>
              </tool>
            </toolChain>
          </folderInfo>
          <sourceEntries>
            <entry excluding="build" flags="VALUE_WORKSPACE_PATH|RESOLVED" kind="sourcePath" name=""/>
          </sourceEntries>
        </configuration>
      </storageModule>
    </cconfiguration>
  </storageModule>
  <storageModule moduleId="cdtBuildSystem" version="4.0.0">
    <project id="BluePill.pinlab" name="BluePill"/>
  </storageModule>
</cproject>
"""

_HOWTO = """# Open BluePill in STM32CubeIDE

1. Install GNU Make and GNU Arm Embedded. Ensure the IDE can find `make`,
   `arm-none-eabi-gcc`, `arm-none-eabi-objcopy`, `arm-none-eabi-size` and a
   shell supporting `mkdir -p`. Restart the IDE after changing PATH.
2. Select **File → Import → General → Existing Projects into Workspace**.
   Choose **Select archive file**, browse to this ZIP, check **BluePill** and
   finish. Use a fresh workspace if another BluePill project is already open.
3. Edit `Core/Src/main.c` and choose **Project → Build Project**. The CDT
   external builder runs `make all` from the directory containing Makefile.
   Check the console for errors. The debug image is `build/bluepill.elf`.
4. If your installation lacks the Cross GCC extension, extract the ZIP first.
   Import **C/C++ → Existing Code as Makefile Project** pointing at the
   extracted BluePill directory, or run `make` from its root.

The lessons initialize peripherals directly in C. There is no generated
CubeMX .ioc for this project. Regenerating code from another configuration
can replace your work. See README.md for wiring and FLASHING.md for hardware
instructions. Building this project does not program a connected board.
"""

_SAMPLE_MAIN = '''#include "main.h"
#include "gpio.h"
#include "usart.h"

int main(void)
{
    HAL_Init();
    MX_GPIO_Init();
    MX_USART1_UART_Init();

    /* USER CODE BEGIN 2 */
    uint8_t on[] = "LED ON\\r\\n";
    uint8_t off[] = "LED OFF\\r\\n";
    /* USER CODE END 2 */

    while (1)
    {
        /* USER CODE BEGIN 3 */
        HAL_GPIO_TogglePin(LED_GPIO_Port, LED_Pin);
        if (HAL_GPIO_ReadPin(LED_GPIO_Port, LED_Pin) == GPIO_PIN_SET) {
            HAL_UART_Transmit(&huart1, on, sizeof on - 1, 100);
        } else {
            HAL_UART_Transmit(&huart1, off, sizeof off - 1, 100);
        }
        HAL_Delay(BLINK_PERIOD_MS);
    }
    /* USER CODE END 3 */
}
'''

_SAMPLE_FILES = {
    'Core/Inc/main.h': '''#ifndef BLUEPILL_MAIN_H
#define BLUEPILL_MAIN_H
#include "stm32f1xx_hal.h"

#define LED_GPIO_Port GPIOB
#define LED_Pin GPIO_PIN_0

/* USER CODE BEGIN Private defines */
#define BLINK_PERIOD_MS 500U
/* USER CODE END Private defines */
#endif
''',
    'Core/Inc/gpio.h': '''#ifndef BLUEPILL_GPIO_H
#define BLUEPILL_GPIO_H
#include "main.h"
void MX_GPIO_Init(void);
#endif
''',
    'Core/Src/gpio.c': '''#include "gpio.h"

void MX_GPIO_Init(void)
{
    __HAL_RCC_GPIOB_CLK_ENABLE();
    HAL_GPIO_WritePin(LED_GPIO_Port, LED_Pin, GPIO_PIN_RESET);
    GPIO_InitTypeDef output = {
        .Pin = LED_Pin, .Mode = GPIO_MODE_OUTPUT_PP,
        .Pull = GPIO_NOPULL, .Speed = GPIO_SPEED_FREQ_LOW
    };
    HAL_GPIO_Init(LED_GPIO_Port, &output);
}
''',
    'Core/Inc/usart.h': '''#ifndef BLUEPILL_USART_H
#define BLUEPILL_USART_H
#include "main.h"
extern UART_HandleTypeDef huart1;
void MX_USART1_UART_Init(void);
#endif
''',
    'Core/Src/usart.c': '''#include "usart.h"

UART_HandleTypeDef huart1;

void MX_USART1_UART_Init(void)
{
    __HAL_RCC_GPIOA_CLK_ENABLE();
    __HAL_RCC_USART1_CLK_ENABLE();

    GPIO_InitTypeDef pin = {
        .Pin = GPIO_PIN_9, .Mode = GPIO_MODE_AF_PP,
        .Pull = GPIO_NOPULL, .Speed = GPIO_SPEED_FREQ_HIGH
    };
    HAL_GPIO_Init(GPIOA, &pin);     /* TX on PA9 */
    pin.Pin = GPIO_PIN_10;
    pin.Mode = GPIO_MODE_INPUT;
    HAL_GPIO_Init(GPIOA, &pin);     /* RX on PA10 */

    huart1.Instance = USART1;
    huart1.Init.BaudRate = 115200;
    huart1.Init.WordLength = UART_WORDLENGTH_8B;
    huart1.Init.StopBits = UART_STOPBITS_1;
    huart1.Init.Parity = UART_PARITY_NONE;
    huart1.Init.Mode = UART_MODE_TX_RX;
    huart1.Init.HwFlowCtl = UART_HWCONTROL_NONE;
    huart1.Init.OverSampling = UART_OVERSAMPLING_16;
    if (HAL_UART_Init(&huart1) != HAL_OK) {
        while (1) {}
    }
}
''',
    'reference/BluePill.ioc': '''#MicroXplorer Configuration settings
File.Version=6
Mcu.CPN=STM32F103C8T6
Mcu.Family=STM32F1
Mcu.IP0=NVIC
Mcu.IP1=RCC
Mcu.IP2=SYS
Mcu.IP3=USART1
Mcu.IPNb=4
Mcu.Name=STM32F103C(8-B)Tx
Mcu.Package=LQFP48
Mcu.Pin0=PB0
Mcu.Pin1=PA9
Mcu.Pin2=PA10
Mcu.Pin3=VP_SYS_VS_Systick
Mcu.PinsNb=4
Mcu.UserName=STM32F103C8Tx
PA9.Mode=Asynchronous
PA9.Signal=USART1_TX
PA10.Mode=Asynchronous
PA10.Signal=USART1_RX
PB0.GPIOParameters=GPIO_Label
PB0.GPIO_Label=LED
PB0.Locked=true
PB0.Signal=GPIO_Output
ProjectManager.ProjectFileName=BluePill.ioc
ProjectManager.ProjectName=BluePill
ProjectManager.TargetToolchain=STM32CubeIDE
RCC.HCLKFreq_Value=8000000
RCC.IPParameters=HCLKFreq_Value,SYSCLKFreq_VALUE
RCC.SYSCLKFreq_VALUE=8000000
USART1.BaudRate=115200
USART1.IPParameters=VirtualMode,BaudRate
USART1.VirtualMode=VM_ASYNC
VP_SYS_VS_Systick.Mode=SysTick
VP_SYS_VS_Systick.Signal=SYS_VS_Systick
board=custom
''',
}


def sample_project() -> bytes:
    """Small multi-file application for learning the complete ZIP round trip."""
    entries = _read_archive(export_cube(_SAMPLE_MAIN))
    entries.update({'BluePill/' + name: data for name, data in _SAMPLE_FILES.items()})
    entries['BluePill/Makefile'] = entries['BluePill/Makefile'].replace(
        b'Core/Src/main.c', b'Core/Src/main.c Core/Src/gpio.c Core/Src/usart.c')
    entries['BluePill/CUBEIDE.md'] = _HOWTO.split('The lessons initialize')[0] + """## Blink and log

Watch PB0 toggle every 500 ms. USART1 at 115200 baud sends LED ON and LED OFF.
For a first edit, set BLINK_PERIOD_MS in Core/Inc/main.h to 100U and rebuild.
Inspect Core/Src/gpio.c and Core/Src/usart.c to see how each peripheral starts.
See README.md for wiring and FLASHING.md for hardware instructions.

This example is hand-written in the CubeMX file layout. The configuration
in reference/BluePill.ioc documents its pin assignments. The Makefile builds
the C sources directly. For a CubeMX experiment, copy the configuration to a
separate folder first. Regeneration can overwrite the application and startup
files, including changes outside USER CODE blocks.
"""
    return _pack(entries)
