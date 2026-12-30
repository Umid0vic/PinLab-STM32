import { flashBytes, sha256Hex, validateImage } from './firmware.mjs'
import { PINS } from './peripherals.mjs'
import { isHAL, usesLabHeader, validateProject } from './project-validation.mjs'

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true })
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
function readJSON(data) {
  const body = JSON.parse(decoder.decode(data))
  if (!isObject(body)) throw Error('Expected a JSON request object.')
  return body
}

function jsonResponse(body, status = 200) {
  return { status, contentType: 'application/json', bytes: encoder.encode(JSON.stringify(body)) }
}
function binaryResponse(bytes, contentType = 'application/octet-stream') {
  return { status: 200, contentType, bytes: Uint8Array.from(bytes) }
}
function base64Decode(text) {
  if (typeof text !== 'string' || text.length > 90000 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text)) {
    throw Error('Invalid base64 firmware image.')
  }
  return Uint8Array.from(atob(text), character => character.charCodeAt(0))
}
function base64Encode(data) {
  // Avoid the engine's argument limit for a complete 64 KiB flash image.
  let text = ''
  for (let offset = 0; offset < data.length; offset += 16384) {
    text += String.fromCharCode(...data.subarray(offset, offset + 16384))
  }
  return btoa(text)
}

// These ranges are the STM32 kit limits also enforced by the former local API.
// Reject malformed values before a tick can change any register or queue.
function validateInputs(inputs) {
  if (!isObject(inputs)) throw Error('Expected simulator inputs as an object.')
  for (const [name, maximum] of [['adc', 4095], ['adc3', 4095], ['distance', 400], ['mcp3008', 1023]]) {
    const value = inputs[name]
    if (value === undefined || (name === 'mcp3008' && value === null)) continue
    if (!Number.isInteger(value) || value < 0 || value > maximum) throw Error(`Invalid ${name} value.`)
  }
  if (inputs.tmp102 != null && (!Number.isFinite(inputs.tmp102) || inputs.tmp102 < -40 || inputs.tmp102 > 125)) {
    throw Error('Invalid tmp102 value.')
  }
  for (const name of ['button', 'motion']) {
    if (inputs[name] !== undefined && typeof inputs[name] !== 'boolean') throw Error(`Invalid ${name} value.`)
  }
  if (inputs.patches != null) {
    if (!isObject(inputs.patches)) throw Error('Expected pin patches as an object.')
    for (const [pin, value] of Object.entries(inputs.patches)) {
      if (!Object.hasOwn(PINS, pin) || !Number.isInteger(value) || value < 0 || value > 4095) {
        throw Error('Use Blue Pill pins PA0–PA15, PB0–PB15 or PC13–PC15 with values from 0 to 4095.')
      }
    }
  }
  if (inputs.rx !== undefined && (typeof inputs.rx !== 'string' || Array.from(inputs.rx).length > 256)) {
    throw Error('Serial input must contain at most 256 characters.')
  }
  if (inputs.breakpoints !== undefined && (!Array.isArray(inputs.breakpoints) || inputs.breakpoints.length > 128 ||
      inputs.breakpoints.some(line => !Number.isInteger(line)))) {
    throw Error('Use at most 128 integer breakpoint lines.')
  }
}

class ExpiredSession extends Error {}

/** Local request interface. All data remains in the worker that owns the CPU. */
export function createApi({ getRuntime, getCompiler, getSupport, getTools, clock = () => performance.now() }) {
  const sessions = new Map()
  function release(key) {
    const session = sessions.get(key)
    sessions.delete(key)
    session?.machine.close()
  }
  function current(key) {
    const session = sessions.get(key)
    if (!session) throw new ExpiredSession('The board session expired. Run the program again.')
    session.lastUsed = clock()
    return session
  }
  async function build(data) {
    const body = readJSON(data)
    let image = null
    let machine
    if (body.image != null) {
      if (body.source || body.files) throw Error('Select a firmware image or C source.')
      image = flashBytes(base64Decode(body.image), 'bin')
      machine = (await getRuntime()).fromBinary(image)
    } else {
      const { source = '', files = null } = body
      if (typeof source !== 'string' || !source.trim()) throw Error('Write your main.c first.')
      const support = await getSupport()
      validateProject(source, files, support)
      const hal = files !== null || isHAL(source, support)
      if (hal && [source, ...Object.values(files ?? {})].some(usesLabHeader)) {
        throw Error('Choose either STM32 HAL or lab.h.')
      }
      const [runtime, compiled] = await Promise.all([
        getRuntime(), getCompiler().then(compiler => compiler.compile(source, files)),
      ])
      machine = runtime.fromElf(compiled.elf, compiled.warnings)
      try {
        if (hal && !usesLabHeader(source)) image = flashBytes(machine.elf, 'elf')
      } catch (error) {
        machine.close()
        throw error
      }
    }
    try {
      const now = clock()
      for (const [key, session] of sessions) if (now - session.lastUsed > 1800000) release(key)
      if (sessions.size >= 12) {
        const oldest = [...sessions].sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0][0]
        release(oldest)
      }
      const id = crypto.randomUUID()
      const imageDigest = image ? await sha256Hex(image) : null
      sessions.set(id, { machine, image, lastUsed: now })
      return jsonResponse({ id, size: (image ?? machine.elf).length, warnings: machine.warnings, digest: imageDigest })
    } catch (error) {
      machine.close()
      throw error
    }
  }
  async function cubeImport(data, kind) {
    if (['elf', 'hex', 'bin'].includes(kind)) {
      const image = flashBytes(data, kind)
      const [stack, reset] = validateImage(image)
      return jsonResponse({ projectType: kind.toUpperCase(), size: image.length, stack, reset,
        digest: await sha256Hex(image), image: base64Encode(image),
        warnings: ['Firmware mode starts at reset. Use Registers to step instructions.'] })
    }
    if (!['zip', 'ioc'].includes(kind)) throw Error('Import a project ZIP, .ioc configuration or .elf, .hex or .bin image.')
    return jsonResponse((await getTools()).importProject(data))
  }
  async function cubeExport(data) {
    if (data.length < 4) throw Error('Missing project data.')
    const size = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0, true)
    if (size > 3 << 20 || size + 4 > data.length) throw Error('Invalid project size.')
    const body = readJSON(data.subarray(4, size + 4))
    const { source, files = null } = body
    const tools = await getTools()
    tools.validateProject(source, files)
    if (!source.trim() || body.image || usesLabHeader(source)) throw Error('Choose a Cube project or HAL program with a main.c file.')
    const original = data.length > size + 4 ? data.subarray(size + 4) : null
    return binaryResponse(tools.exportCube(source, files, original), 'application/zip')
  }
  async function dispatch(path, method, data) {
    try {
      if (path === '/api/build' && method === 'POST') return await build(data)
      if (path.startsWith('/api/board/')) {
        const key = path.split('/').at(-1)
        if (method === 'DELETE') {
          release(key)
          return { status: 204, contentType: 'text/plain', bytes: new Uint8Array() }
        }
        if (method === 'POST') {
          const { ms, inputs } = readJSON(data)
          if (!Number.isInteger(ms) || ms < -1 || ms > 500) throw Error('Invalid simulator step.')
          validateInputs(inputs)
          return jsonResponse(current(key).machine.tick(ms, inputs))
        }
      }
      if (method === 'GET') {
        if (path === '/api/lab.h') return binaryResponse(encoder.encode((await getSupport())['lab.h']), 'text/plain')
        if (path.startsWith('/api/drivers/')) {
          const file = (await getTools()).readable(path.split('/').at(-1))
          if (file) return binaryResponse(file, 'text/plain')
        }
        if (path.startsWith('/api/firmware/')) {
          const { machine } = current(path.split('/').at(-1))
          if (!machine.elf.length) throw Error('Imported firmware has no source build.')
          return binaryResponse(machine.elf)
        }
        if (path.startsWith('/api/flash-kit/')) {
          const { image } = current(path.split('/').at(-1))
          if (!image) throw Error('Only board firmware can be packaged.')
          return binaryResponse(await (await getTools()).flashPackage(image), 'application/zip')
        }
        if (path === '/api/cube/example') return binaryResponse((await getTools()).sampleProject(), 'application/zip')
      }
      if (method === 'POST') {
        if (path.startsWith('/api/cube/import?kind=')) return await cubeImport(data, path.split('=')[1])
        if (path === '/api/cube/export') return await cubeExport(data)
        if (path === '/api/export') return binaryResponse((await getTools()).exportProject(readJSON(data).source), 'application/zip')
      }
      return jsonResponse({ detail: 'Unknown simulator request.' }, 404)
    } catch (error) {
      return jsonResponse({ detail: String(error.message || error).slice(0, 8000) },
        error instanceof ExpiredSession ? 410 : 400)
    }
  }
  return { dispatch }
}
