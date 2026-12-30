import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import path from 'node:path'
import { createMachineRuntime } from '../engine/js/machine.mjs'
import { createCompiler } from '../experiments/browser-compiler/compiler.mjs'
import { collectSupport, collectProjectAssets } from '../experiments/browser-compiler/support.mjs'
import { createApi } from '../engine/js/api.mjs'
import { createProjectTools } from '../engine/js/board-project.mjs'

const unicornRequire = createRequire(new URL('../experiments/browser-runtime/package.json', import.meta.url))
const capstoneRequire = createRequire(new URL('../experiments/browser-app/package.json', import.meta.url))

export async function testRuntime() {
  const { instance } = await WebAssembly.instantiate(await readFile(new URL('../engine/blood/peripherals.wasm', import.meta.url)))
  instance.exports.__wasm_call_ctors?.()
  const runtime = await createMachineRuntime({
    createUnicorn: unicornRequire('@alexaltea/unicorn-js/arm'),
    createCapstone: capstoneRequire('@alexaltea/capstone-js'),
    capstoneWasmUrl: path.join(path.dirname(capstoneRequire.resolve('@alexaltea/capstone-js')), 'capstone.wasm'),
    model: instance.exports,
  })
  const support = await collectSupport()
  const compiler = createCompiler({ support: { ...support,
    'compiler_rt.o': gunzipSync(await readFile(new URL('../experiments/browser-compiler/runtime/compiler_rt.o.gz', import.meta.url))),
  } })
  let tools
  const getTools = async () => tools ??= createProjectTools(await collectProjectAssets())
  const api = createApi({ getRuntime: async () => runtime, getCompiler: async () => compiler,
    getSupport: async () => support, getTools })
  async function machine(source, files = null) {
    const result = await compiler.compile(source, files)
    return runtime.fromElf(result.elf, result.warnings)
  }
  return { runtime, compiler, machine, api, getTools }
}
