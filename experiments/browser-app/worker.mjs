import createUnicorn from './unicorn.mjs'
import createCapstone from './capstone.mjs'
import { createMachineRuntime } from './engine/machine.mjs'
import { createApi } from './engine/api.mjs'
import { createProjectTools } from './engine/board-project.mjs'
import { loadSupport, loadProjectAssets } from '../compiler/assets.mjs'

let runtime
let runtimeInstance
let compiler
let tools
async function startRuntime() {
  const response = await fetch(new URL('../blood-model.wasm', import.meta.url))
  if (!response.ok) throw Error(`Unable to load the Blood model (${response.status}).`)
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer())
  instance.exports.__wasm_call_ctors?.()
  runtimeInstance = await createMachineRuntime({ createUnicorn, createCapstone,
    capstoneWasmUrl: new URL('capstone.wasm', import.meta.url).href, model: instance.exports })
  return runtimeInstance
}
function getRuntime() {
  return runtime ??= startRuntime().catch(error => { runtime = undefined; throw error })
}
function getCompiler() {
  return compiler ??= import('../compiler/browser.mjs').then(module => module.loadCompiler())
    .catch(error => { compiler = undefined; throw error })
}
function getTools() {
  return tools ??= loadProjectAssets().then(createProjectTools)
    .catch(error => { tools = undefined; throw error })
}
const api = createApi({ getRuntime, getCompiler, getSupport: loadSupport, getTools })
let queue = Promise.resolve()
self.onmessage = ({ data: request }) => {
  queue = queue.then(async () => {
    try {
      const result = await api.dispatch(request.path, request.method, request.data)
      const fatal = runtimeInstance?.getFatalError() ?? null
      self.postMessage({ id: request.id, ...result, fatal }, [result.bytes.buffer])
    } catch (error) {
      const bytes = new TextEncoder().encode(JSON.stringify({ detail: String(error.message || error) }))
      const fatal = runtimeInstance?.getFatalError() ?? null
      self.postMessage({ id: request.id, status: 400, contentType: 'application/json', bytes, fatal }, [bytes.buffer])
    }
  })
}
