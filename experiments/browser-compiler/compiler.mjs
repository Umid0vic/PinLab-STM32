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

/** Compile user C with real ARM Clang/LLD in a WebAssembly virtual filesystem. */
export function createCompiler({ support, assetLoader }) {
  if (assetLoader) setAssetLoader(assetLoader)
  let basicObjects
  let halObjects
  const headerNames = new Set(Object.keys(support).filter((path) => path.startsWith('hal/') && path.endsWith('.h'))
    .map((path) => path.split('/').at(-1)))

  async function compile(source, files = null) {
    const input = validate(source, files, support)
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
