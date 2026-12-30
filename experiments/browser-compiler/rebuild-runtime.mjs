// Rebuild the trusted Cortex-M3 arithmetic object with standalone Zig 0.13.0.
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const VERSION = '0.13.0'
const target = fileURLToPath(new URL('runtime/compiler_rt.o.gz', import.meta.url))

function runZig(executable, args, work, env) {
  const result = spawnSync(executable, args, {
    cwd: work, env, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (result.error?.code === 'ENOENT') throw Error(`Install standalone Zig ${VERSION} and add zig to PATH, or supply its executable path.`)
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw Error(`Zig ${args[0]} failed with status ${result.status}. ${result.stderr.trim()}`)
  }
  return result.stdout.trim()
}

function libraryDirectory(info) {
  // Zig releases have reported the environment in JSON and Zig Object
  // Notation (ZON). Read the one required string without evaluating either.
  try {
    const value = JSON.parse(info).lib_dir
    if (typeof value === 'string') return value
  } catch {}
  const value = /^\s*\.lib_dir\s*=\s*("(?:\\.|[^"\\])*")\s*,?\s*$/m.exec(info)?.[1]
  if (value) return JSON.parse(value)
  throw Error('Could not read lib_dir from zig env.')
}

function validateObject(bytes) {
  if (bytes.length < 52 || ![0x7f, 69, 76, 70, 1, 1, 1].every((byte, i) => bytes[i] === byte) ||
      bytes.readUInt16LE(16) !== 1 || bytes.readUInt16LE(18) !== 40) {
    throw Error('Expected a relocatable little-endian 32-bit ARM ELF object from Zig.')
  }
}

async function main(args) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`Usage: node rebuild-runtime.mjs [zig executable]\nRequires standalone Zig ${VERSION}.`)
    return
  }
  if (args.length > 1) throw Error('Supply at most one Zig executable path.')
  let executable = args[0] || 'zig'
  if (/[\\/]/.test(executable)) executable = resolve(executable)
  const work = await mkdtemp(join(tmpdir(), 'pinlab-zig-'))
  try {
    const env = { ...process.env, ZIG_LOCAL_CACHE_DIR: join(work, 'local'), ZIG_GLOBAL_CACHE_DIR: join(work, 'global') }
    const version = runZig(executable, ['version'], work, env)
    if (version !== VERSION) throw Error(`This object requires Zig ${VERSION}. Found ${version}.`)
    const lib = resolve(work, libraryDirectory(runZig(executable, ['env'], work, env)))
    runZig(executable, [
      'build-obj', join(lib, 'compiler_rt.zig'), '-target', 'thumb-freestanding-eabi', '-mcpu', 'cortex_m3',
      '-O', 'ReleaseSmall', '-femit-bin=compiler_rt.o', '-fno-compiler-rt', '-ffunction-sections', '-fdata-sections',
    ], work, env)
    const object = await readFile(join(work, 'compiler_rt.o'))
    validateObject(object)
    const compressed = gzipSync(object, { level: 9 })
    // Replace the checked-in object only after a successful build and check.
    const staging = await mkdtemp(join(dirname(target), '.runtime-rebuild-'))
    try {
      const source = join(staging, 'compiler_rt.o.gz')
      await writeFile(source, compressed)
      await rename(source, target)
    } finally {
      await rm(staging, { recursive: true, force: true })
    }
    console.log(`Rebuilt ${target} (${object.length} bytes before gzip).`)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

try {
  await main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
