import { loadPyodide } from './pyodide/pyodide.mjs'
import { installUnicornBridge } from './unicorn-bridge.mjs'
import { installCapstone } from './capstone-bridge.mjs'
import { installBloodBridge } from './blood-bridge.mjs'

let runtime
let compiler
async function getBytes(path) {
  const response = await fetch(new URL(path, import.meta.url))
  if (!response.ok) throw Error(`Unable to load ${path} (${response.status}).`)
  return new Uint8Array(await response.arrayBuffer())
}
async function startRuntime() {
  const pyodide = await loadPyodide({ indexURL: new URL('./pyodide/', import.meta.url).href })
  const shim = new TextDecoder().decode(await getBytes('unicorn_shim.py'))
  const bridge = await installUnicornBridge(pyodide, shim)
  await installCapstone(pyodide, new URL('capstone.wasm', import.meta.url).href)
  await installBloodBridge(pyodide, await getBytes('../blood-model.wasm'))
  pyodide.unpackArchive(await getBytes('engine.zip'), 'zip')
  pyodide.runPython('import browser_api')
  return { pyodide, api: pyodide.pyimport('browser_api'), bridge }
}
async function getRuntime() {
  if (!runtime) runtime = startRuntime().catch(error => { runtime = undefined; throw error })
  return runtime
}
async function getCompiler() {
  if (!compiler) compiler = import('../compiler/browser.mjs').then(module => module.loadCompiler())
    .catch(error => { compiler = undefined; throw error })
  return compiler
}
async function execute({ path, method, data }) {
  // The compiler and Python runtime initialize in parallel on a source build.
  // Both remain in this worker so compilation cannot block the UI thread.
  const sourceBuild = path === '/api/build' && method === 'POST'
    ? JSON.parse(new TextDecoder().decode(data)) : null
  const compiling = sourceBuild && sourceBuild.image == null
    ? getCompiler().then(compiler => compiler.compile(sourceBuild.source ?? '', sourceBuild.files ?? null))
    : Promise.resolve(null)
  const [{ pyodide, api, bridge }, built] = await Promise.all([getRuntime(), compiling])
  const input = pyodide.toPy(data)
  let elf
  let result
  try {
    if (built) elf = pyodide.toPy(built.elf)
    result = built ? api.dispatch(path, method, input, elf, built.warnings) : api.dispatch(path, method, input)
    const [status, contentType, bytes] = result.toJs()
    return { status, contentType, bytes: Uint8Array.from(bytes), fatal: bridge.getFatalError() }
  } finally {
    result?.destroy()
    elf?.destroy()
    input?.destroy()
  }
}

let queue = Promise.resolve()
self.onmessage = ({ data: request }) => {
  queue = queue.then(async () => {
    try {
      const result = await execute(request)
      self.postMessage({ id: request.id, ...result }, [result.bytes.buffer])
    } catch (error) {
      const message = String(error.message || error).trim()
      const detail = error.name === 'PythonError' ? message.split('\n').at(-1) : message
      const bytes = new TextEncoder().encode(JSON.stringify({ detail }))
      const fatal = runtime ? (await runtime.catch(() => null))?.bridge.getFatalError() : null
      self.postMessage({ id: request.id, status: 400, contentType: 'application/json', bytes, fatal }, [bytes.buffer])
    }
  })
}
