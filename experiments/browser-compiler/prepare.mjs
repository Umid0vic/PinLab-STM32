import { mkdir, readFile, writeFile, copyFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import path from 'node:path'
import { collectSupport, collectProjectExtras } from './support.mjs'

const destination = process.argv[2]
if (!destination) throw Error('Usage: node prepare.mjs OUTPUT_DIRECTORY')
const require = createRequire(import.meta.url)
const packageRoot = path.dirname(require.resolve('microbit-clang-wasm/package.json'))
const compress = promisify(gzip)
const assets = await readdir(path.join(packageRoot, 'gen'))
await mkdir(destination, { recursive: true })
async function save(name, bytes) {
  if (bytes.length > 25 * 1024 * 1024) throw Error(`${name} exceeds Cloudflare's static asset limit.`)
  await writeFile(path.join(destination, name), bytes)
  console.log(`${name}: ${bytes.length.toLocaleString('en-US')} bytes`)
}
for (const name of assets.filter(name => /\.(wasm|tar)$/.test(name))) {
  await save(`${name}.gz`, await compress(await readFile(path.join(packageRoot, 'gen', name)), { level: 1 }))
}
await copyFile(path.join(packageRoot, 'gen/bundle.js'), path.join(destination, 'toolchain.mjs'))
const compiler = await readFile(new URL('compiler.mjs', import.meta.url), 'utf8')
await save('compiler.mjs', Buffer.from(compiler.replace("'microbit-clang-wasm'", "'./toolchain.mjs'")))
await copyFile(fileURLToPath(new URL('browser.mjs', import.meta.url)), path.join(destination, 'browser.mjs'))
await copyFile(fileURLToPath(new URL('assets.mjs', import.meta.url)), path.join(destination, 'assets.mjs'))
const support = await collectSupport()
support['compiler_rt.o'] = true
await save('compiler_rt.o.gz', await readFile(new URL('runtime/compiler_rt.o.gz', import.meta.url)))
await copyFile(fileURLToPath(new URL('runtime/Zig-LICENSE.txt', import.meta.url)), path.join(destination, 'zig-LICENSE.txt'))
await save('support.json.gz', await compress(Buffer.from(JSON.stringify(support))))
await save('project-extras.json.gz', await compress(Buffer.from(JSON.stringify(await collectProjectExtras()))))
for (const name of ['LICENSE.txt', 'LICENSES']) {
  await copyFile(path.join(packageRoot, name), path.join(destination, `toolchain-${name}.txt`))
}

// The compressed source bundle includes the project's vendor headers and HAL.
for (const [source, name] of [
  ['../../engine/hal/Drivers/STM32F1xx_HAL_Driver/LICENSE.md', 'stm32-hal-LICENSE.md'],
  ['../../engine/hal/Drivers/CMSIS/Device/ST/STM32F1xx/License.md', 'stm32-cmsis-LICENSE.md'],
  ['../../engine/hal/Drivers/CMSIS/LICENSE.txt', 'cmsis-LICENSE.txt'],
  ['../../LICENSE', 'pinlab-LICENSE.txt'],
]) {
  await copyFile(fileURLToPath(new URL(source, import.meta.url)), path.join(destination, name))
}
