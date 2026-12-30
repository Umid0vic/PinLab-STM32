import { createSession, setAssetLoader } from 'microbit-clang-wasm'

const driver = 'hal/Drivers/STM32F1xx_HAL_Driver'
const cmsis = 'hal/Drivers/CMSIS'
const device = `${cmsis}/Device/ST/STM32F1xx`
const halFlags = [
  '-DSTM32F103xB', '-DUSE_HAL_DRIVER', '-Ihal/Core/Inc', `-I${driver}/Inc`,
  `-I${cmsis}/Include`, `-I${device}/Include`,
]
const flags = [
  '--target=arm-none-eabi', '-mcpu=cortex-m3', '-mthumb', '-mfloat-abi=soft',
  '--sysroot=/usr', '-ffreestanding', '-std=gnu11', '-ffunction-sections', '-fdata-sections',
  '-funsigned-char', '-gdwarf-4', '-gline-tables-only', '-Wall', '-ferror-limit=6',
]
const include = /^\s*#\s*include\s*[<"]([^>"]+)[>"]/gm
const maxSource = 128 * 1024
const encoder = new TextEncoder()

function tree(files) {
  const root = Object.create(null)
  for (const [path, content] of Object.entries(files)) {
    const names = path.split('/')
    const leaf = names.pop()
    let branch = root
    for (const name of names) branch = branch[name] ??= Object.create(null)
    branch[leaf] = content
  }
  return root
}

function validate(source, files, support) {
  const all = { 'main.c': source }
  const names = new Set(['main.c'])
  const reserved = new Set([...Object.keys(support).map((path) => path.split('/').at(-1).toLowerCase()),
    'stdint.h', 'stddef.h', 'stdbool.h', 'sysmem.c', 'syscalls.c'])
  if (files && (typeof files !== 'object' || Array.isArray(files) || Object.keys(files).length > 63)) {
    throw Error('A source project can contain up to 64 files including main.c.')
  }
  for (const [path, text] of Object.entries(files ?? {})) {
    const key = path.toLowerCase()
    const name = key.split('/').at(-1)
    if (path.length > 200 || !/\.[ch]$/.test(path) || names.has(key) || key.startsWith('drivers/') ||
        key.startsWith('hal/') || path.split('/').some((part) => ['.', '..', '__proto__', 'prototype', 'constructor'].includes(part) ||
        !/^[A-Za-z0-9._+() @-]+$/.test(part)) || (reserved.has(name) && name !== 'main.h')) {
      throw Error(`Invalid, duplicate or reserved source path: ${path}`)
    }
    names.add(key)
    all[path] = text
  }
  let total = 0
  let units = 0
  for (const [path, text] of Object.entries(all)) {
    if (typeof text !== 'string' || text.includes('\0') || encoder.encode(text).length > maxSource) {
      throw Error(`${path} must be C text of at most 128 KiB.`)
    }
    total += encoder.encode(text).length
    if (path.endsWith('.c')) units++
  }
  if (total > 512 * 1024 || units > 24) throw Error('Source project exceeds the combined size or C file limit.')
  if (!source.trim()) throw Error('Write your main.c first.')
  return all
}

// Resolve project headers before they enter the compiler's virtual filesystem.
// This also bounds the expansion of untrusted project headers.
function prepareIncludes(input) {
  const directive = /^([ \t]*#\s*include[ \t]*)[<"]([^>"\r\n]+)[>"]/gm
  function resolve(path, header) {
    if (header.startsWith('/') || !header.endsWith('.h')) return null
    const local = path === 'main.c' ? 'Core/Src' : path.split('/').slice(0, -1).join('/')
    for (const directory of [local, 'Core/Inc', 'Inc', '', 'Core/Src', 'Src']) {
      const parts = []
      for (const part of `${directory}/${header}`.split('/')) {
        if (part === '..') {
          if (parts.length && parts.at(-1) !== '..') parts.pop()
          else parts.push(part)
        } else if (part && part !== '.') parts.push(part)
      }
      const candidate = parts.join('/')
      if (Object.hasOwn(input, candidate)) return candidate
    }
    return null
  }

  const dependencies = new Map()
  const prepared = Object.fromEntries(Object.entries(input).map(([path, source]) => {
    const headers = []
    const rewritten = source.replace(directive, (match, prefix, header) => {
      const resolved = resolve(path, header)
      headers.push(resolved)
      return resolved ? `${prefix}<${resolved}>` : match
    })
    dependencies.set(path, headers)
    return [path, rewritten]
  }))

  for (const unit of Object.keys(input).filter(path => path.endsWith('.c'))) {
    const active = new Set()
    const once = new Set()
    let count = 0
    let size = 0
    function visit(path) {
      if (once.has(path)) return
      if (active.has(path)) {
        if (/^[ \t]*#\s*ifndef\s+([A-Za-z_]\w*)[ \t\r]*\n\s*#\s*define\s+\1\b/m.test(input[path])) return
        throw Error(`${path}: recursive header inclusion. Add an include guard.`)
      }
      if (active.size >= 24) throw Error(`${path}: include nesting exceeds 24 levels.`)
      active.add(path)
      if (/^[ \t]*#\s*pragma\s+once\b/m.test(input[path])) once.add(path)
      size += encoder.encode(input[path]).length
      if (size > 2 * 1024 * 1024) throw Error(`${unit}: expanded headers exceed 2 MiB.`)
      for (const header of dependencies.get(path)) {
        if (++count > 256) throw Error(`${unit}: too many nested or repeated includes.`)
        if (header) visit(header)
      }
      active.delete(path)
    }
    visit(unit)
  }
  return prepared
}

/** Compile user C with real ARM Clang/LLD in a WebAssembly virtual filesystem. */
export function createCompiler({ support, assetLoader }) {
  if (assetLoader) setAssetLoader(assetLoader)
  let basicObjects
  let halObjects
  const headerNames = new Set(Object.keys(support).filter((path) => path.startsWith('hal/') && path.endsWith('.h'))
    .map((path) => path.split('/').at(-1)))

  async function compile(source, files = null) {
    const input = prepareIncludes(validate(source, files, support))
    const includes = Object.values(input).flatMap((text) => Array.from(text.matchAll(include), (m) => m[1]))
    const hal = files !== null || includes.some((name) => headerNames.has(name))
    if (hal && includes.includes('lab.h')) throw Error('Choose either STM32 HAL or lab.h.')
    const session = createSession()
    const built = {}
    let diagnostics = ''
    async function run(argv, trusted = false) {
      const decoder = new TextDecoder()
      let errors = ''
      const capture = (bytes) => {
        if (bytes) errors = (errors + decoder.decode(bytes, { stream: true })).slice(0, 8192)
      }
      const code = await session.run(argv, { stdout: capture, stderr: capture })
      errors += decoder.decode()
      if (!trusted) diagnostics = (diagnostics + errors).slice(0, 8192)
      if (code !== 0) throw Error(errors.trim() || `Compiler exited with status ${code}.`)
    }

    const trusted = Object.fromEntries(Object.entries(support).filter(([path]) =>
      hal ? path.startsWith('hal/') : !path.startsWith('hal/')))
    await session.writeTree(tree(trusted))
    const supportSources = hal ? Object.keys(trusted).filter((path) => path.endsWith('.c') &&
      path !== 'hal/Core/Src/main.c') : ['startup.c']
    let cached = hal ? halObjects : basicObjects
    if (!cached) {
      const candidate = {}
      for (const [i, path] of supportSources.entries()) {
        const name = `__pinlab_support_${i}.o`
        await run(['clang', ...flags, ...(hal ? halFlags : []), '-Os', '-I.', '-c', path, '-o', name], true)
        candidate[name] = await session.readFile(name)
      }
      cached = candidate
      if (hal) halObjects = cached
      else basicObjects = cached
    } else await session.writeTree(cached)

    await session.writeTree(tree(input))
    const units = Object.keys(input).filter((path) => path.endsWith('.c'))
    for (const [i, path] of units.entries()) {
      const name = `__pinlab_unit_${i}.o`
      await run(['clang', ...flags, '-O0', '-I.', '-ICore/Inc', '-IInc', '-ICore/Src', '-ISrc',
        ...(hal ? halFlags : []), '-c', path, '-o', name])
      built[name] = await session.readFile(name)
    }
    const script = hal ? 'hal/STM32F103C8.ld' : 'memory.ld'
    const linkArgs = ['ld.lld', '--threads=1', '--gc-sections', '-z', 'max-page-size=4096', '-T', script,
      ...Object.keys(cached), ...Object.keys(built)]
    // The package includes a compiler-rt archive built for Cortex-M4. Until an
    // M3 archive is supplied, use only a known M3 helper object from PinLab.
    if (support['compiler_rt.o']) {
      await session.writeFile('compiler_rt.o', support['compiler_rt.o'])
      linkArgs.push('compiler_rt.o')
    }
    await run([...linkArgs, '-o', 'main.elf'])
    const elf = await session.readFile('main.elf')
    if (!elf) throw Error('Linker did not create an ELF file.')
    return { elf, warnings: diagnostics.trim() }
  }
  return { compile }
}
