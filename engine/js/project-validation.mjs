const encoder = new TextEncoder()
const include = /^\s*#\s*include\s*[<"]([^>"]+\.h)[>"]/
const leaf = path => path.split('/').at(-1)

function includes(source) {
  return source.replace(/^\ufeff/, '').split(/\r\n|[\r\n\v\f\x1c-\x1e\x85\u2028\u2029]/).map(line => include.exec(line)?.[1])
}

export function usesLabHeader(source) {
  return includes(source).includes('lab.h')
}

function validateText(source, filename) {
  if (typeof source !== 'string' || source.includes('\0') || source.length > 131072) {
    throw Error(`${filename} must be C text of at most 128 KiB.`)
  }
  // TextEncoder replaces unpaired UTF-16 surrogates. Reject them before it does.
  if (/[\uD800-\uDFFF]/u.test(source)) throw Error(`${filename} is not valid UTF-8.`)
  const size = encoder.encode(source).length
  if (size > 131072) throw Error(`${filename} exceeds 128 KiB.`)
  return size
}

export function createProjectValidation(assets) {
  const headers = new Set(Object.keys(assets).map(path => path.replace(/^hal\//, '')).filter(path => path.endsWith('.h') &&
    (path.startsWith('Drivers/STM32F1xx_HAL_Driver/Inc/') ||
     path.startsWith('Drivers/CMSIS/Device/ST/STM32F1xx/Include/') ||
     path.startsWith('Drivers/CMSIS/Include/'))).map(leaf))
  headers.add('main.h')
  headers.add('stm32f1xx_hal_conf.h')
  const reserved = new Set([...headers, 'lab.h', 'stdint.h', 'stddef.h', 'stdbool.h',
    'startup.c', 'memory.c', 'system_stm32f1xx.c', 'sysmem.c', 'syscalls.c'].filter(name => name !== 'main.h')
    .map(name => name.toLowerCase()))

  function isHAL(source) {
    return includes(source).some(name => headers.has(name))
  }

  function validateProject(source, files = null) {
    let total = validateText(source, 'main.c')
    if (files === null || files === undefined) return
    if (typeof files !== 'object' || Array.isArray(files) || Object.keys(files).length > 63) {
      throw Error('A source project can contain up to 64 files including main.c.')
    }
    const names = new Set()
    let units = 1
    for (const [name, text] of Object.entries(files)) {
      const parts = name.split('/')
      if (name.length > 200 || !/\.[ch]$/.test(name) || parts.some(part =>
        !/^[A-Za-z0-9._+() @-]+$/.test(part) || ['.', '..', '__proto__', 'prototype', 'constructor'].includes(part))) {
        throw Error('Expected relative C or header filenames of at most 200 characters.')
      }
      const key = name.toLowerCase(), base = leaf(key)
      if (names.has(key) || key.startsWith('drivers/') || key.startsWith('hal/') || base === 'main.c' || reserved.has(base)) {
        throw Error(`Duplicate or reserved project file: ${name}`)
      }
      names.add(key)
      if (name.endsWith('.c')) units++
      if (units > 24) throw Error('A source project can contain up to 24 C files including main.c.')
      total += validateText(text, name)
      if (total > 524288) throw Error('Combined sources and headers must fit in 512 KiB.')
    }
  }

  return { isHAL, usesLabHeader, validateProject, reserved }
}

export function isHAL(source, assets) {
  return createProjectValidation(assets).isHAL(source)
}

export function validateProject(source, files, assets) {
  return createProjectValidation(assets).validateProject(source, files)
}
