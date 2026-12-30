import { mkdir, readFile, writeFile, copyFile, readdir, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const dist = path.resolve(process.argv[2] || path.join(root, 'web/dist-browser'))
const target = path.join(dist, 'browser')
const require = createRequire(import.meta.url)
const unicornRequire = createRequire(new URL('../browser-runtime/package.json', import.meta.url))
const unicorn = path.dirname(unicornRequire.resolve('@alexaltea/unicorn-js/arm'))
const capstone = path.dirname(require.resolve('@alexaltea/capstone-js'))
const fflate = path.resolve(path.dirname(require.resolve('fflate')), '..')
// Always remove obsolete runtime assets before a developer or production build.
for (const name of ['browser', 'compiler', 'blood']) await rm(path.join(dist, name), { recursive: true, force: true })
await mkdir(path.join(target, 'engine'), { recursive: true })
const result = spawnSync(process.execPath, [path.join(here, '../browser-compiler/prepare.mjs'), path.join(dist, 'compiler')], { stdio: 'inherit' })
if (result.status !== 0) throw Error(`Compiler asset preparation failed with status ${result.status}`)
async function esm(source, filename, factory) {
  const body = await readFile(source)
  await writeFile(path.join(target, filename), Buffer.concat([body, Buffer.from(`\nexport default ${factory};\n`)]))
}
await esm(path.join(unicorn, 'unicorn_arm.js'), 'unicorn.mjs', 'MUnicorn')
await esm(path.join(capstone, 'capstone.js'), 'capstone.mjs', 'MCapstone')
await copyFile(path.join(capstone, 'capstone.wasm'), path.join(target, 'capstone.wasm'))
await copyFile(path.join(capstone, '../LICENSE'), path.join(target, 'capstone-LICENSE.txt'))
await copyFile(path.join(unicorn, '../LICENSE'), path.join(target, 'unicorn-LICENSE.txt'))
await copyFile(path.join(fflate, 'esm/browser.js'), path.join(target, 'engine/fflate.mjs'))
await copyFile(path.join(fflate, 'LICENSE'), path.join(target, 'fflate-LICENSE.txt'))
for (const name of await readdir(path.join(root, 'engine/js'))) {
  if (!name.endsWith('.mjs') || name.endsWith('.test.mjs')) continue
  const source = await readFile(path.join(root, 'engine/js', name), 'utf8')
  await writeFile(path.join(target, 'engine', name), source.replaceAll(/(['"])fflate\1/g, "'./fflate.mjs'"))
}
await copyFile(path.join(root, 'engine/blood/BLOOD-LICENSE.txt'), path.join(target, 'BLOOD-LICENSE.txt'))
await copyFile(path.join(here, 'worker.mjs'), path.join(target, 'worker.mjs'))
const bloodTarget = path.join(dist, 'blood')
await mkdir(bloodTarget, { recursive: true })
for (const name of ['index.html', 'browser.mjs', 'benchmark.mjs']) {
  await copyFile(path.join(here, '../blood', name), path.join(bloodTarget, name))
}
console.log(`Prepared static browser runtime in ${dist}`)
