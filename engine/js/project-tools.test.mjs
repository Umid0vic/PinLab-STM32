import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import { collectProjectAssets } from '../../experiments/browser-compiler/support.mjs'
import { testRuntime } from '../../tests/runtime.mjs'
import { createProjectTools } from './board-project.mjs'
import { asBytes, packProjectArchive, readProjectArchive } from './project-zip.mjs'
import { flashBytes, hexText, validateImage } from './firmware.mjs'
import { main as flashCLI } from '../hal/flash_bluepill.mjs'

const assets = await collectProjectAssets()
const tools = createProjectTools(assets)
const MAIN = '#include "main.h"\nint main(void) { HAL_Init(); for (;;) {} }\n'
const IOC = `#MicroXplorer Configuration settings
File.Version=6
Mcu.CPN=STM32F103C8T6
Mcu.Family=STM32F1
Mcu.Name=STM32F103C(8-B)Tx
Mcu.UserName=STM32F103C8Tx
PA0-WKUP.Signal=ADCx_IN0
PC13-TAMPER-RTC.GPIO_Label=STATUS
PC13-TAMPER-RTC.Signal=GPIO_Output
PB7.Signal=I2C1_SDA
ProjectManager.ProjectName=My sketch
VP_SYS_VS_Systick.Signal=SYS_VS_Systick
`

const archive = entries => packProjectArchive(Object.entries(entries))
const readText = bytes => new TextDecoder().decode(bytes)
const equalBytes = (a, b, message) => assert.equal(Buffer.compare(Buffer.from(a), Buffer.from(b)), 0, message)
let runtimePromise
const getRuntime = () => runtimePromise ??= testRuntime()

test('standalone Cube configuration and pin report', () => {
  for (const data of [asBytes(IOC), archive({ 'My sketch.ioc': IOC })]) {
    const project = tools.importProject(data)
    assert.equal(project.mcu, 'STM32F103C8T6')
    assert.equal(project.ioc, IOC)
    assert.equal(project.name, 'My sketch')
    assert.equal(project.source, '')
    assert.deepEqual(project.files, {})
    assert.deepEqual(project.pins, { PA0: 'ADCx_IN0', PC13: 'GPIO_Output', PB7: 'I2C1_SDA' })
    assert.deepEqual(project.labels, { PC13: 'STATUS' })
    assert.ok(project.warnings.length)
  }
})

test('Cube round trip preserves opaque files, BOM and CRLF, and strips build artifacts', () => {
  const root = 'Download/My sketch/'
  const files = {
    'Core/Src/main.c': '\ufeff' + MAIN.replace(/\n/g, '\r\n'),
    'Core/Src/gpio.c': '#include "gpio.h"\n',
    'Core/Inc/gpio.h': 'void MX_GPIO_Init(void);\n',
    'Core/Inc/main.h': '#include "stm32f1xx_hal.h"\r\n',
    'Core/Src/stm32f1xx_hal_msp.c': 'void HAL_MspInit(void) {}',
    'Core/Src/stm32f1xx_it.c': '#include "main.h"',
    'Core/Inc/stm32f1xx_it.h': 'void SysTick_Handler(void);',
    'Core/Inc/stm32f1xx_hal_conf.h': '#error use the bundled HAL',
    'Core/Src/system_stm32f1xx.c': '#error use the bundled CMSIS',
    'Core/Src/syscalls.c': '#error skip',
    'Core/Src/sysmem.c': '#error skip',
    'Core/Startup/startup_stm32f103c8tx.s': 'startup',
    'STM32F103C8TX_FLASH.ld': 'custom linker file',
    'Drivers/HAL/Src/foo.c': '#error vendor',
    'Drivers/CMSIS/Include/stm32f1xx.h': 'device headers',
    'Middlewares/Third_party/foo.c': '#error middleware',
    '.project': '<projectDescription><name>My sketch</name></projectDescription>',
    '.cproject': '<cproject/>', '.settings/project.prefs': 'key=value\n',
    'My sketch.ioc': IOC, 'README.md': 'Notes', 'Makefile': 'all:\n\t@false\n',
  }
  const generated = { 'Debug/app.elf': 'ELF', 'Release/objects.list': 'a.o', 'build/a.o': 'OBJ' }
  const original = archive(Object.fromEntries(Object.entries({ ...files, ...generated }).map(([p, v]) => [root + p, v])))
  const project = tools.importProject(original)
  assert.equal(project.projectType, 'CubeIDE')
  assert.equal(project.source, MAIN)
  assert.equal(project.main, 'Core/Src/main.c')
  assert.deepEqual(Object.keys(project.files).sort(), [
    'Core/Inc/main.h', 'Core/Src/gpio.c', 'Core/Inc/gpio.h', 'Core/Src/stm32f1xx_it.c',
    'Core/Inc/stm32f1xx_it.h', 'Core/Src/stm32f1xx_hal_msp.c',
  ].sort())
  const changed = unzipSync(tools.exportCube(MAIN, { 'Core/Inc/main.h': '#define CHANGED 1\n' }, original))
  assert.deepEqual(Object.keys(changed).sort(), Object.keys(files).map(path => root + path).sort())
  for (const [path, value] of Object.entries(files)) {
    equalBytes(changed[root + path], asBytes(path === 'Core/Inc/main.h' ? '#define CHANGED 1\r\n' : value), path)
  }
  const edited = MAIN.replace('HAL_Init();', 'HAL_Init(); HAL_Delay(200);')
  const updated = tools.exportCube(edited, project.files, original)
  assert.equal(tools.importProject(updated).source, edited)
  equalBytes(unzipSync(updated)[root + project.main].subarray(0, 3), Uint8Array.of(0xef, 0xbb, 0xbf))
  assert.throws(() => tools.exportCube(MAIN, { 'Core/Src/untracked.c': '' }, original))
  assert.throws(() => tools.exportCube(MAIN, { '../main.c': '' }, original))
})

test('legacy Src/Inc layout and new CDT Makefile board export', () => {
  const original = archive({ 'Archive/Src/main.c': MAIN, 'Archive/Inc/main.h': '#pragma once' })
  const project = tools.importProject(original)
  assert.equal(project.main, 'Src/main.c')
  assert.deepEqual(project.files, { 'Inc/main.h': '#pragma once' })
  assert.ok(project.warnings.length)
  assert.deepEqual(tools.importProject(tools.exportCube(MAIN, null, original)), project)
  const newProject = tools.exportCube(MAIN)
  const files = unzipSync(newProject)
  assert.match(readText(files['BluePill/.project']), /<name>BluePill<\/name>/)
  assert.match(readText(files['BluePill/.cproject']), /<builder[^>]+command="make"[^>]+managedBuildOn="false"/)
  for (const path of ['Core/Src/startup.c', 'STM32F103C8.ld', 'Makefile', 'CUBEIDE.md',
    'Drivers/STM32F1xx_HAL_Driver/Src/stm32f1xx_hal_gpio.c', 'flash_bluepill.mjs', 'FLASHING.md']) {
    assert.ok(files['BluePill/' + path].length, path)
  }
  assert.equal(tools.importProject(newProject).source, MAIN)
  assert.throws(() => tools.exportCube('#include "lab.h"\nint main(void) {}'))
  assert.equal(tools.readable('../Makefile'), null)
  assert.ok(tools.readable('stm32f1xx_hal_gpio.c').length)
})

test('sample Cube project compiles and a header edit changes blink period', async () => {
  const original = tools.sampleProject()
  const project = tools.importProject(original)
  assert.equal(project.pins.PB0, 'GPIO_Output')
  assert.equal(project.pins.PA9, 'USART1_TX')
  const makefile = readText(unzipSync(original)['BluePill/Makefile'])
  for (const name of Object.keys(project.files).filter(name => name.endsWith('.c'))) assert.ok(makefile.includes(name))
  const { machine } = await getRuntime()
  for (const period of [500, 100]) {
    const files = { ...project.files, 'Core/Inc/main.h': project.files['Core/Inc/main.h'].replace('500U', `${period}U`) }
    const edited = tools.importProject(tools.exportCube(project.source, files, original))
    const board = await machine(edited.source, edited.files)
    try {
      let frame = board.tick(0, {})
      for (const [ms, led, message] of [[20, 1, 'LED ON'], [period, 0, 'LED OFF'], [period, 1, 'LED ON']]) {
        const target = frame.time + ms
        let serial = ''
        for (let attempts = 0; frame.time < target && attempts < 50; attempts++) {
          frame = board.tick(Math.min(100, Math.ceil(target - frame.time)), {})
          assert.ok(!frame.error && !frame.stopped, frame.error)
          serial += frame.serial
        }
        assert.ok(frame.time >= target, 'Firmware did not reach the requested virtual time.')
        assert.equal(frame.pins.PB0, led)
        assert.match(serial, new RegExp(message))
      }
    } finally { board.close() }
  }
})

test('reject malformed or ambiguous Cube projects and invalid source text', () => {
  const other = 'Mcu.CPN=STM32F411CEU6\n'
  assert.ok(tools.importProject(asBytes(other)).warnings.length)
  for (const data of [new Uint8Array(), Uint8Array.of(0x50, 0x4b, 3, 4), asBytes('not a project'),
    archive({ 'doc.md': 'notes' }), archive({ 'main.c': 'x', 'Test.ioc': other }),
    archive({ 'main.c': 'x', 'testA.ioc': IOC, 'testB.ioc': IOC }),
    archive({ 'a/main.c': MAIN, 'b/main.c': MAIN }), archive({ 'main.c': '\x00' }), archive({ 'main.c': Uint8Array.of(255) })]) {
    assert.throws(() => tools.importProject(data))
  }
  for (const files of [
    Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`Core/Src/f${i}.c`, 'x'])),
    Object.fromEntries(Array.from({ length: 64 }, (_, i) => [`Core/Inc/f${i}.h`, 'x'])),
    { 'Core/Inc/large.h': 'x'.repeat(131073) },
    Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`Core/Inc/f${i}.h`, 'x'.repeat(131072)])),
  ]) assert.throws(() => tools.importProject(archive({ 'main.c': MAIN, ...files })))
  assert.throws(() => tools.validateProject('bad\ud800'))
  assert.doesNotThrow(() => tools.validateProject('// emoji 😃\n' + MAIN))
})

test('archive path safety, XML restrictions, checksums and resource limits', () => {
  for (const path of ['../outside', '/absolute', 'folder/../main.c', './file.c', 'C:/project', 'a\\b.c',
    'foo//bar', 'NUL.txt', 'MAIN.C', 'main.c/other', 'folder/a.']) {
    assert.throws(() => tools.importProject(archive({ 'main.c': MAIN, [path]: 'file' })), undefined, path)
  }
  const symlink = zipSync({ 'main.c': asBytes(MAIN), alias: [asBytes('main.c'), { os: 3, attrs: 0o120777 << 16 }] })
  assert.throws(() => tools.importProject(symlink), /ZIP links/)
  for (const declaration of ['<!DOCTYPE x>', '<!ENTITY y "a">']) {
    const xml = Buffer.concat([Buffer.of(0xff, 0xfe), Buffer.from(declaration, 'utf16le')])
    assert.throws(() => tools.importProject(archive({ 'main.c': MAIN, '.project': xml })), /XML declarations/)
  }
  assert.throws(() => tools.importProject(new Uint8Array(16 * 1024 * 1024 + 1)), /16 MiB/)
  const plain = archive({ 'main.c': MAIN, 'notes.txt': 'abc' })
  const mutate = change => {
    const bytes = plain.slice(), view = new DataView(bytes.buffer)
    const end = bytes.length - 22, central = view.getUint32(end + 16, true)
    change(view, end, central)
    return bytes
  }
  assert.throws(() => readProjectArchive(mutate((view, end) => {
    view.setUint16(end + 8, 4097, true); view.setUint16(end + 10, 4097, true)
  })), /Too many files/)
  assert.throws(() => readProjectArchive(mutate((view, _, central) => view.setUint32(central + 24, 64 * 1024 * 1024 + 1, true))), /64 MiB/)
  assert.throws(() => readProjectArchive(mutate((view, _, central) => view.setUint32(central + 16, 0, true))), /checksum/)
  assert.throws(() => readProjectArchive(mutate((view, _, central) => view.setUint32(central + 24, 1, true))), /stated size/)
})

const FLASH = 0x08000000, STACK = 0x20005000
const image = new Uint8Array(10)
const imageView = new DataView(image.buffer)
imageView.setUint32(0, STACK, true)
imageView.setUint32(4, FLASH + 9, true)
imageView.setUint16(8, 0xe7fe, true)

const hexRecord = (offset, kind, payload = []) => {
  const row = [payload.length, offset >>> 8, offset & 255, kind, ...payload]
  row.push(-row.reduce((sum, byte) => sum + byte, 0) & 255)
  return ':' + Buffer.from(row).toString('hex') + '\n'
}

function singleSegmentElf() {
  const data = new Uint8Array(84 + image.length), view = new DataView(data.buffer)
  data.set([0x7f, 69, 76, 70, 1, 1, 1])
  for (const [at, n] of [[16, 2], [18, 40], [40, 52], [42, 32], [44, 1]]) view.setUint16(at, n, true)
  for (const [at, n] of [[20, 1], [24, FLASH + 9], [28, 52], [52, 1], [56, 84], [60, FLASH],
    [64, FLASH], [68, image.length], [72, image.length], [76, 5], [80, 4]]) view.setUint32(at, n, true)
  data.set(image, 84)
  return data
}

test('ELF header and load segment bounds', () => {
  const elf = singleSegmentElf()
  equalBytes(flashBytes(elf, 'elf'), image)
  for (const [offset, method, value] of [
    [4, 'setUint8', 2], [5, 'setUint8', 2], [16, 'setUint16', 1], [18, 'setUint16', 3],
    [28, 'setUint32', elf.length], [42, 'setUint16', 24], [44, 'setUint16', 129],
    [56, 'setUint32', elf.length], [60, 'setUint32', STACK - 4], [64, 'setUint32', FLASH - 1],
    [72, 'setUint32', image.length - 1],
  ]) {
    const invalid = elf.slice()
    new DataView(invalid.buffer)[method](offset, value, true)
    assert.throws(() => flashBytes(invalid, 'elf'), undefined, `offset ${offset}`)
  }
  assert.throws(() => flashBytes(elf.subarray(0, -1), 'elf'))
})

test('binary and Intel HEX round trip, sparse images and invalid records', () => {
  for (const size of [10, 16, 17, 65536]) {
    const bytes = new Uint8Array(size).fill(0xa5)
    bytes.set(image)
    equalBytes(flashBytes(bytes, 'bin'), bytes)
    const hex = hexText(bytes)
    assert.ok(hex.startsWith(':020000040800F2\n'))
    assert.ok(hex.endsWith(':00000001FF\n'))
    equalBytes(flashBytes(asBytes(hex.replace(/\n/g, '\r\n')), 'hex'), bytes)
  }
  const prefix = hexRecord(0, 4, [0x08, 0x00]), eof = hexRecord(0, 1)
  const vectors = image.subarray(0, 8).slice()
  new DataView(vectors.buffer).setUint32(4, FLASH + 17, true)
  const start = prefix + hexRecord(0, 0, vectors)
  const sparse = flashBytes(asBytes(start + hexRecord(16, 0, [0xfe, 0xe7]) + eof), 'hex')
  equalBytes(sparse, Uint8Array.from([...vectors, ...new Uint8Array(8).fill(255), 0xfe, 0xe7]))
  assert.throws(() => flashBytes(asBytes(start + hexRecord(24, 0, [0]) + eof), 'hex'), /Incomplete/)
  const [, data] = hexText(image).split('\n').map(line => line + '\n')
  for (const bad of [prefix + data.slice(0, -3) + '00\n' + eof, prefix + data.replace('FE', 'XX') + eof,
    prefix + data, prefix + data + eof + data, prefix + data + data + eof, data + eof,
    prefix + data + hexRecord(65535, 0, [120, 120]) + eof, prefix + data + hexRecord(0, 7) + eof]) {
    assert.throws(() => flashBytes(asBytes(bad), 'hex'))
  }
})

test('invalid vectors are rejected before simulator import and flash packaging', async () => {
  const long = new Uint8Array(65537); long.set(image)
  const invalid = [new Uint8Array(), long]
  for (const [offset, value] of [[0, STACK - 1], [0, STACK + 4], [0, 0x1ffffffc],
    [4, FLASH + 8], [4, FLASH + 5], [4, FLASH + 11]]) {
    const bytes = image.slice(); new DataView(bytes.buffer).setUint32(offset, value, true); invalid.push(bytes)
  }
  invalid.push(image.subarray(0, -1))
  for (const bytes of invalid) {
    assert.throws(() => validateImage(bytes))
    assert.throws(() => flashBytes(bytes, 'bin'))
    await assert.rejects(() => tools.flashPackage(bytes))
  }
})

test('HAL ELF includes mutable data initializer in raw flash', async () => {
  const source = `#include "stm32f1xx_hal.h"
static uint8_t greeting[] = "Boot\\r\\n";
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
}`
  const { runtime, compiler } = await getRuntime()
  const { elf } = await compiler.compile(source)
  const raw = flashBytes(elf, 'elf')
  const board = runtime.fromBinary(raw)
  try {
    assert.equal(board.tick(0, {}).registers.sp, STACK)
    const state = board.tick(80, {})
    assert.equal(state.serial, 'Boot\r\nRoot\r\n')
    assert.ok(!state.error && !state.stopped)
    assert.equal(state.line, 0)
    equalBytes(flashBytes(asBytes(hexText(raw)), 'hex'), raw)
  } finally { board.close() }
})

test('flash kit contains identical images, hash, helper and license notices', async () => {
  const files = unzipSync(await tools.flashPackage(image))
  assert.deepEqual(Object.keys(files).sort(), ['BluePill/bluepill.bin', 'BluePill/bluepill.hex',
    'BluePill/bluepill.sha256', 'BluePill/flash_bluepill.mjs', 'BluePill/FLASHING.md', 'BluePill/SOURCES.md',
    'BluePill/Drivers/CMSIS/LICENSE.txt', 'BluePill/Drivers/CMSIS/Device/ST/STM32F1xx/License.md',
    'BluePill/Drivers/STM32F1xx_HAL_Driver/LICENSE.md'].sort())
  equalBytes(files['BluePill/bluepill.bin'], image)
  equalBytes(flashBytes(files['BluePill/bluepill.hex'], 'hex'), image)
  assert.equal(readText(files['BluePill/bluepill.sha256']).trim(), createHash('sha256').update(image).digest('hex'))
  equalBytes(files['BluePill/flash_bluepill.mjs'], asBytes(assets['flash_bluepill.mjs']))
})

test('local flash CLI dry run, exact mock ST-LINK arguments and corrupt file rejection', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pinlab-flash-'))
  try {
    const path = join(dir, 'Image with spaces.bin'), digest = createHash('sha256').update(image).digest('hex')
    await writeFile(path, image)
    await writeFile(join(dir, 'Image with spaces.sha256'), digest + '\n')
    const logs = [], calls = []
    const run = (...args) => { calls.push(args); return { status: 7 } }
    const log = line => logs.push(line)
    assert.equal(flashCLI([path], run, log), 0)
    assert.equal(calls.length, 0)
    assert.ok(logs.some(line => line.includes('Dry run complete')))
    assert.ok(logs.some(line => line.includes(digest)))
    assert.equal(flashCLI([path, '--flash', '--serial', 'A01234', '--cli', 'AlternateCLITool'], run, log), 7)
    assert.deepEqual(calls, [['AlternateCLITool', ['-c', 'port=SWD', 'freq=1000', 'sn=A01234', '-w', path,
      '0x08000000', '-v', '-rst'], { stdio: 'inherit' }]])
    assert.throws(() => flashCLI([path, '--flash', '--serial', 'bad-probe'], run, log))
    await writeFile(path, Uint8Array.from([...image, 0]))
    assert.throws(() => flashCLI([path, '--flash'], run, log), /differs/)
    assert.equal(calls.length, 1)
  } finally { await rm(dir, { recursive: true, force: true }) }
})
