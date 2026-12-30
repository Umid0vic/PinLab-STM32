import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const dist = path.resolve(process.argv[2] || path.join(root, 'web/dist-browser'))
const target = path.join(dist, 'browser')
const runtime = path.join(here, '../browser-runtime')
const pyodide = path.join(runtime, 'node_modules/pyodide')
const unicorn = path.join(runtime, 'node_modules/@alexaltea/unicorn-js')
const capstone = path.join(here, 'node_modules/@alexaltea/capstone-js')
await mkdir(path.join(target, 'pyodide'), { recursive: true })
const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.status !== 0) throw Error(`${command} failed with status ${result.status}`)
}
run(process.execPath, [path.join(here, '../browser-compiler/prepare.mjs'), path.join(dist, 'compiler')])
run(process.env.PINLAB_PYTHON || 'python3', [path.join(here, 'prepare-python.py'), target])
for (const name of ['pyodide.mjs', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
  await copyFile(path.join(pyodide, name), path.join(target, 'pyodide', name))
}
async function esm(source, filename, factory) {
  const body = await readFile(source)
  await writeFile(path.join(target, filename), Buffer.concat([body, Buffer.from(`\nexport default ${factory};\n`)]))
}
await esm(path.join(unicorn, 'dist/unicorn_arm.js'), 'unicorn.mjs', 'MUnicorn')
await esm(path.join(capstone, 'dist/capstone.js'), 'capstone.mjs', 'MCapstone')
await copyFile(path.join(capstone, 'dist/capstone.wasm'), path.join(target, 'capstone.wasm'))
await copyFile(path.join(capstone, 'LICENSE'), path.join(target, 'capstone-LICENSE.txt'))
await copyFile(path.join(runtime, 'unicorn_shim.py'), path.join(target, 'unicorn_shim.py'))
for (const [source, filename, module] of [
  [path.join(runtime, 'unicorn-bridge.mjs'), 'unicorn-bridge.mjs', '@alexaltea/unicorn-js/arm'],
  [path.join(here, 'capstone-bridge.mjs'), 'capstone-bridge.mjs', '@alexaltea/capstone-js'],
]) {
  const local = filename.replace('-bridge', '')
  await writeFile(path.join(target, filename), (await readFile(source, 'utf8')).replace(`'${module}'`, `'./${local}'`))
}
await copyFile(path.join(runtime, 'blood-bridge.mjs'), path.join(target, 'blood-bridge.mjs'))
await copyFile(path.join(root, 'engine/blood/BLOOD-LICENSE.txt'), path.join(target, 'BLOOD-LICENSE.txt'))
await copyFile(path.join(here, 'worker.mjs'), path.join(target, 'worker.mjs'))
const bloodTarget = path.join(dist, 'blood')
await mkdir(bloodTarget, { recursive: true })
for (const name of ['index.html', 'browser.mjs', 'benchmark.mjs']) {
  await copyFile(path.join(here, '../blood', name), path.join(bloodTarget, name))
}
console.log(`Prepared static browser runtime in ${dist}`)
