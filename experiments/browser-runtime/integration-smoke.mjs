import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { loadPyodide } from 'pyodide'
import { installUnicornBridge } from './unicorn-bridge.mjs'
import { installBloodBridge } from './blood-bridge.mjs'
import { installCapstone } from '../browser-app/capstone-bridge.mjs'
import { createCompiler } from '../browser-compiler/compiler.mjs'
import { collectSupport } from '../browser-compiler/support.mjs'

if (!process.argv[2]) throw Error('Provide the engine.zip path from prepare-python.py')
const py = await loadPyodide()
await installBloodBridge(py, await readFile(new URL('../../engine/blood/peripherals.wasm', import.meta.url)))
const runtime = await installUnicornBridge(py, await readFile(new URL('unicorn_shim.py', import.meta.url), 'utf8'))
await installCapstone(py, fileURLToPath(new URL('../browser-app/node_modules/@alexaltea/capstone-js/dist/capstone.wasm', import.meta.url)))
py.unpackArchive(new Uint8Array(await readFile(process.argv[2])),  'zip')
const support = await collectSupport()
support['compiler_rt.o'] = gunzipSync(await readFile(new URL('../browser-compiler/runtime/compiler_rt.o.gz', import.meta.url)))
const compiler = createCompiler({ support })
const fixtures = [
  { name: 'hello', source: '#include "lab.h"\nint main(void) { serialBegin(115200); serialPrint("Hello, STM32!\\n"); return 0; }', ms: 100 },
  { name: 'hal-blink', source: await readFile(new URL('../../examples/15-hal-blink.c', import.meta.url), 'utf8'), ms: 1200 },
  { name: 'i2c', source: await readFile(new URL('../../examples/17-hal-i2c.c', import.meta.url), 'utf8'), ms: 1200, expect: /TMP102: 30\.0000 C/ },
  { name: 'spi', source: await readFile(new URL('../../examples/18-hal-spi.c', import.meta.url), 'utf8'), ms: 1200, expect: /CH0: 512/ },
  { name: 'copy-dma', source: await readFile(new URL('../../examples/19-hal-dma.c', import.meta.url), 'utf8'), ms: 1200, expect: /Copy OK/ },
  { name: 'uart-dma', source: await readFile(new URL('../../examples/20-hal-uart-dma.c', import.meta.url), 'utf8'), ms: 1200, expect: /USART1 via DMA/ },
  { name: 'adc-dma', source: await readFile(new URL('../../examples/21-hal-adc-dma.c', import.meta.url), 'utf8'), ms: 1200, expect: /ADC1: 2048/ },
  { name: 'i2c-dma', source: await readFile(new URL('../../examples/22-hal-i2c-dma.c', import.meta.url), 'utf8'), ms: 1200, expect: /I2C DMA: 30\.0000 C/ },
  { name: 'spi-dma', source: await readFile(new URL('../../examples/23-hal-spi-dma.c', import.meta.url), 'utf8'), ms: 1200, expect: /SPI DMA: 512/ },
  { name: 'systick', source: await readFile(new URL('../../examples/12-systick.c', import.meta.url), 'utf8'), ms: 1200 },
]
for (const fixture of fixtures) {
  const start = performance.now()
  const { elf } = await compiler.compile(fixture.source)
  const compilationMs = performance.now() - start
  py.FS.writeFile('main.elf', elf)
  py.globals.set('duration', fixture.ms)
  const runStart = performance.now()
  const result = JSON.parse(py.runPython(`
from engine import Machine
import json
with open('main.elf', 'rb') as binary:
    machine = Machine.from_elf(binary.read())
logs = []
levels = set()
for i in range(500):
    frame = machine.tick(100, {'adc': 2048, 'tmp102': 30, 'mcp3008': 512})
    logs.append(frame['serial'])
    levels.add(frame['pins']['PB0'])
    if frame['error'] or frame['stopped'] or frame['time'] >= duration:
        break
result = json.dumps(dict(log=''.join(logs), levels=list(levels), frame=frame))
machine.cpu.close()
result
`))
  assert.equal(runtime.getFatalError(), null)
  assert.equal(result.frame.error, '')
  if (fixture.name === 'hello') assert.match(result.log, /Hello, STM32!/)
  if (fixture.name === 'hal-blink') assert.deepEqual(result.levels.sort(), [0, 1])
  if (fixture.name === 'systick') assert.match(result.log, /Ticks: 0\nTicks: 100/)
  if (fixture.expect) assert.match(result.log, fixture.expect)
  console.log(`${fixture.name}: compile ${Math.round(compilationMs)} ms, run ${Math.round(performance.now()-runStart)} ms, virtual ${result.frame.time} ms, GPIO ${result.levels}, serial ${JSON.stringify(result.log)}, instruction ${result.frame.asm}`)
}
