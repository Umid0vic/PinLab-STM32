import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const engine = fileURLToPath(new URL('../../engine/', import.meta.url))
export async function collectSupport() {
  const files = Object.create(null)
  async function visit(relative) {
    for (const entry of await readdir(path.join(engine, relative), { withFileTypes: true })) {
      const name = `${relative}/${entry.name}`
      if (entry.isDirectory()) await visit(name)
      else if (/\.[ch]$/.test(name) && name !== 'hal/Core/Src/main.c') {
        files[name] = await readFile(path.join(engine, name), 'utf8')
      }
    }
  }
  for (const name of ['lab.h', 'startup.c', 'memory.ld', 'hal/STM32F103C8.ld']) {
    files[name] = await readFile(path.join(engine, name), 'utf8')
  }
  await visit('hal/Core')
  await visit('hal/Drivers')
  return files
}

export async function collectProjectExtras() {
  const files = Object.create(null)
  const hal = path.join(engine, 'hal')
  async function visit(relative) {
    for (const entry of await readdir(path.join(hal, relative), { withFileTypes: true })) {
      const name = `${relative}/${entry.name}`
      if (entry.isDirectory()) await visit(name)
      else if (/\.(txt|md)$/.test(name)) files[name] = await readFile(path.join(hal, name), 'utf8')
    }
  }
  for (const name of ['Makefile', 'README.md', 'SOURCES.md', 'FLASHING.md', 'flash_bluepill.mjs']) {
    files[name] = await readFile(path.join(hal, name), 'utf8')
  }
  await visit('Drivers')
  await visit('Core')
  return files
}

export async function collectProjectAssets() {
  const [support, extras] = await Promise.all([collectSupport(), collectProjectExtras()])
  return { ...Object.fromEntries(Object.entries(support).filter(([name]) => name.startsWith('hal/'))
    .map(([name, text]) => [name.slice(4), text])), ...extras }
}
