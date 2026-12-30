// Inspect CubeMX and CubeIDE projects as data. Never run their build scripts.
import { asBytes, checkUpload, packProjectArchive, readProjectArchive } from './project-zip.mjs'
import { PROJECT, CPROJECT, HOWTO, SAMPLE_MAIN, SAMPLE_FILES } from './cube-templates.mjs'

const MAX_SOURCE = 128 * 1024
const MAX_IOC = 512 * 1024
const vendorDirs = new Set(['drivers', 'cmsis', 'middlewares', 'middleware', 'startup', 'bsp',
  'examples', 'templates', 'documentation', 'utilities', 'tests', 'test'])
const pinPattern = /^(P[A-K](?:1[0-5]|[0-9]))(?:[- (][^.]*)?\.(Signal|GPIO_Label)$/
const decoder = new TextDecoder('utf-8', { fatal: true })

function text(data, name, limit) {
  if (data.length > limit || data.includes(0)) throw Error(`${name} must be a text file of at most ${limit / 1024} KiB.`)
  try {
    return decoder.decode(data).replace(/\r\n/g, '\n')
  } catch {
    throw Error(`Save ${name} as UTF-8 before importing.`)
  }
}

function parseIOC(raw, fallback, standalone) {
  const ioc = text(raw, '.ioc', MAX_IOC)
  const fields = {}, pins = {}, labels = {}, warnings = []
  for (const line of ioc.split(/\r\n|[\r\n\v\f\x1c-\x1e\x85\u2028\u2029]/)) {
    const equals = line.indexOf('=')
    if (equals < 0) continue
    const key = line.slice(0, equals).trim(), value = line.slice(equals + 1).trim()
    if (!key || key.startsWith('#') || key.startsWith('!')) continue
    if (key.startsWith('ProjectManager.') || key.startsWith('Mcu.')) fields[key] = value
    const match = pinPattern.exec(key)
    if (match) (match[2] === 'Signal' ? pins : labels)[match[1]] = value
  }
  if (!Object.keys(fields).length && !Object.keys(pins).length) {
    throw Error('Expected a CubeMX .ioc file or a ZIP that contains one STM32 project.')
  }
  const mcu = fields['Mcu.CPN'] || fields['Mcu.UserName'] || fields['Mcu.Name'] || ''
  const family = fields['Mcu.Family'] || ''
  if ((mcu && !/^(?:STM32F103C8|STM32F103C\(8-B\))/i.test(mcu)) ||
      (family && family.toUpperCase() !== 'STM32F1')) {
    const message = `PinLab targets STM32F103C8. This .ioc specifies ${(mcu || family).slice(0, 80)}.`
    if (!standalone) throw Error(message)
    warnings.push(message)
  } else if (!mcu) warnings.push('Verify the MCU. The .ioc does not identify a specific STM32F103C8.')
  if (standalone) warnings.push('This is a pin configuration. Generate C code in STM32CubeMX and import the project ZIP to run it.')
  return { name: (fields['ProjectManager.ProjectName'] || fallback).slice(0, 120), mcu: mcu || family,
    ioc, pins, labels, warnings }
}

function standalone(data, fallback) {
  return { ...parseIOC(data, fallback, true), main: '', source: '', files: {}, projectType: 'IOC' }
}

function stem(path) {
  const name = path.split('/').at(-1)
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(0, dot) : name
}

function encodeChange(raw, value) {
  // Preserve unchanged files, including their UTF-8 BOM and CRLF newlines.
  if (value.replace(/\r\n/g, '\n') === text(raw, 'Source', MAX_SOURCE)) return raw
  if (raw.some((byte, i) => byte === 13 && raw[i + 1] === 10)) {
    value = value.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n')
  }
  if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) value = '\ufeff' + value
  return asBytes(value)
}

export function createCubeTools({ reserved, validateProject, usesLabHeader, exportProject }) {
  function appPath(name) {
    const parts = name.toLowerCase().split('/')
    const base = parts.pop()
    if (parts.some(path => vendorDirs.has(path) || path.startsWith('.'))) return false
    if (reserved.has(base) || base === 'system_stm32f1xx.h' || base === 'core_cm3.h' ||
        base.endsWith('conf.h') || base.startsWith('startup_') || base.startsWith('system_stm32')) return false
    if (base.startsWith('stm32f1xx_hal') || base.startsWith('stm32f1xx_ll')) {
      return ['stm32f1xx_hal_msp.c', 'stm32f1xx_hal_timebase_tim.c'].includes(base)
    }
    return /\.[ch]$/.test(name)
  }

  function inspect(entries) {
    const paths = [...entries.keys()]
    const mains = paths.filter(path => path.split('/').at(-1) === 'main.c' && appPath(path))
    const iocs = paths.filter(path => path.toLowerCase().endsWith('.ioc'))
    if (mains.length > 1 || iocs.length > 1) {
      throw Error('Please ZIP one project at a time with a single main.c and at most one .ioc.')
    }
    if (!mains.length) {
      if (iocs.length) return [standalone(entries.get(iocs[0]), stem(iocs[0])), '']
      throw Error('No application main.c or .ioc found in the ZIP.')
    }
    const main = mains[0]
    // Both Core/{Src,Inc} and the older {Src,Inc} layouts are valid.
    const relMain = /(?:^|\/)((?:Core\/)?(?:Src\/)?main\.c)$/i.exec(main)[1]
    const prefix = main.slice(0, main.length - relMain.length)
    const project = new Map([...entries].filter(([path]) => path.startsWith(prefix))
      .map(([path, value]) => [path.slice(prefix.length), value]))
    const names = [...project.keys()]
    const ide = names.some(path => /\.(?:project|cproject)$/.test(path))
    const name = prefix.replace(/\/$/, '').split('/').at(-1) || 'BluePill'
    const meta = iocs.length ? parseIOC(entries.get(iocs[0]), stem(iocs[0]), false) : {
      name, mcu: '', ioc: '', pins: {}, labels: {}, warnings: [
        'No .ioc supplied. Verify this project targets STM32F103C8 with 64 KiB flash and 20 KiB RAM.',
      ],
    }
    if (names.some(path => /\.(?:cpp|cxx|cc)$/i.test(path))) {
      meta.warnings.push('C++ files are preserved on export. PinLab compiles C only.')
    }
    if (names.some(path => path.toLowerCase().includes('middlewares/'))) {
      meta.warnings.push('Middleware is excluded from simulation. Calls to it may require replacement.')
    }
    meta.warnings.push('Simulation uses PinLab startup, CMSIS and HAL. Project build scripts and IDE flags are ignored.')
    const source = text(entries.get(main), relMain, MAX_SOURCE)
    if (!source.trim()) throw Error('The application main.c is empty.')
    const files = Object.fromEntries([...project].filter(([path]) => path !== relMain && appPath(path))
      .map(([path, data]) => [path, text(data, path, MAX_SOURCE)]))
    validateProject(source, files)
    return [{ ...meta, main: relMain, source, files, projectType: ide ? 'CubeIDE' : iocs.length ? 'CubeMX' : 'C' }, prefix]
  }

  function importProject(data) {
    checkUpload(data)
    if (data[0] !== 0x50 || data[1] !== 0x4b) return standalone(data, 'CubeMX')
    return inspect(readProjectArchive(data))[0]
  }

  function exportCube(source, files = null, original = null) {
    validateProject(source, files)
    if (usesLabHeader(source)) throw Error('The lab.h API is simulator-only. Open a HAL example for CubeIDE.')
    if (!source.trim()) throw Error('Generate C code in CubeMX before exporting a board project.')
    let entries
    if (original !== null) {
      entries = readProjectArchive(original)
      const [project, prefix] = inspect(entries)
      if (!project.main) throw Error('A .ioc alone has no C project. Generate code in STM32CubeMX first.')
      const edits = { ...files }
      if (Object.keys(edits).some(path => !Object.hasOwn(project.files, path))) {
        throw Error('Only existing application sources from this ZIP can be replaced.')
      }
      validateProject(source, { ...project.files, ...edits })
      edits[project.main] = source
      for (const [path, value] of Object.entries(edits)) {
        const name = prefix + path
        entries.set(name, encodeChange(entries.get(name), value))
      }
    } else {
      if (files && Object.keys(files).length) {
        throw Error('Include the original project ZIP to preserve additional files and build settings.')
      }
      entries = readProjectArchive(exportProject(source))
      entries.set('BluePill/.project', asBytes(PROJECT))
      entries.set('BluePill/.cproject', asBytes(CPROJECT))
      entries.set('BluePill/CUBEIDE.md', asBytes(HOWTO))
    }
    return packProjectArchive(entries)
  }

  function sampleProject() {
    const entries = readProjectArchive(exportCube(SAMPLE_MAIN))
    for (const [path, value] of Object.entries(SAMPLE_FILES)) entries.set('BluePill/' + path, asBytes(value))
    const makefile = new TextDecoder().decode(entries.get('BluePill/Makefile'))
    entries.set('BluePill/Makefile', asBytes(makefile.replaceAll('Core/Src/main.c', 'Core/Src/main.c Core/Src/gpio.c Core/Src/usart.c')))
    entries.set('BluePill/CUBEIDE.md', asBytes(HOWTO.split('The lessons initialize')[0] + `## Blink and log

Watch PB0 toggle every 500 ms. USART1 at 115200 baud sends LED ON and LED OFF.
For a first edit, set BLINK_PERIOD_MS in Core/Inc/main.h to 100U and rebuild.
Inspect Core/Src/gpio.c and Core/Src/usart.c to see how each peripheral starts.
See README.md for wiring and FLASHING.md for hardware instructions.

This example is hand-written in the CubeMX file layout. The configuration
in reference/BluePill.ioc documents its pin assignments. The Makefile builds
the C sources directly. For a CubeMX experiment, copy the configuration to a
separate folder first. Regeneration can overwrite the application and startup
files, including changes outside USER CODE blocks.
`))
    return packProjectArchive(entries)
  }

  return { importProject, exportCube, sampleProject }
}
