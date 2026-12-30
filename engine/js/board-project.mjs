import { createProjectValidation } from './project-validation.mjs'
import { createCubeTools } from './cube.mjs'
import { asBytes, packProjectArchive } from './project-zip.mjs'
import { flashPackage } from './firmware.mjs'

const rootFiles = ['Makefile', 'README.md', 'SOURCES.md', 'STM32F103C8.ld', 'flash_bluepill.mjs', 'FLASHING.md']
const coreHeaders = { 'stm32f1xx_hal_conf.h': 'Core/Inc/stm32f1xx_hal_conf.h', 'startup.c': 'Core/Src/startup.c' }

/** Use the pinned PinLab HAL assets for all board exports and source references. */
export function createProjectTools(assets) {
  const validation = createProjectValidation(assets)
  const { isHAL, usesLabHeader, validateProject } = validation
  const files = [...rootFiles, ...Object.keys(assets).filter(path =>
    /^(?:Drivers|Core)\//.test(path) && /\.(?:h|c|txt|md)$/.test(path) && !path.endsWith('/main.c')).sort()]
  const readablePaths = new Map(files.filter(path =>
    path.startsWith('Drivers/STM32F1xx_HAL_Driver/') && /\.[hc]$/.test(path))
    .map(path => [path.split('/').at(-1), path]))
  for (const [name, path] of Object.entries(coreHeaders)) readablePaths.set(name, path)

  function readable(name) {
    const path = readablePaths.get(name)
    return path && Object.hasOwn(assets, path) ? asBytes(assets[path]) : null
  }

  function exportProject(source) {
    if (typeof source !== 'string') throw Error('Expected C source of at most 128 KiB.')
    if (usesLabHeader(source)) throw Error('The lab.h API is simulator-only. Open a HAL lesson to export a board project.')
    if (!isHAL(source)) throw Error('Choose an STM32 HAL example or include "stm32f1xx_hal.h" in main.c.')
    validateProject(source)
    const entries = new Map()
    for (const path of files) {
      if (!Object.hasOwn(assets, path)) throw Error(`Missing board project asset ${path}.`)
      entries.set('BluePill/' + path, assets[path])
    }
    entries.set('BluePill/Core/Src/main.c', source)
    return packProjectArchive(entries)
  }

  return {
    validateProject, usesLabHeader, isHAL, readable, exportProject,
    ...createCubeTools({ ...validation, exportProject }),
    flashPackage: image => flashPackage(image, assets),
  }
}
