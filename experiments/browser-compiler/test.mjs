import assert from 'node:assert/strict'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { gunzipSync } from 'node:zlib'
import { createCompiler } from './compiler.mjs'
import { collectSupport } from './support.mjs'

const support = await collectSupport()
support['compiler_rt.o'] = gunzipSync(await readFile(new URL('runtime/compiler_rt.o.gz', import.meta.url)))
const compiler = createCompiler({ support })
const examples = new URL('../../examples/', import.meta.url)
function assertArmElf(elf) {
  assert.deepEqual([...elf.slice(0, 4)], [0x7f, 69, 76, 70])
  const header = new DataView(elf.buffer, elf.byteOffset, elf.byteLength)
  assert.equal(header.getUint16(18, true), 40, 'ARM ELF')
  assert.equal(header.getUint16(16, true), 2, 'Executable ELF')
}
const names = (await readdir(examples)).filter(name => /^\d+-.+\.c$/.test(name)).sort()
for (const name of names) {
  const source = await readFile(new URL(`../../examples/${name}`, import.meta.url), 'utf8')
  const start = performance.now()
  const {elf, warnings} = await compiler.compile(source)
  assertArmElf(elf)
  console.log(`${name}: ${elf.byteLength} bytes in ${(performance.now()-start).toFixed(0)} ms`, warnings ? `\n  ${warnings}` : '')
  if (process.env.PINLAB_COMPILER_TEST_DIR) {
    await writeFile(`${process.env.PINLAB_COMPILER_TEST_DIR}/${name}.elf`, elf)
  }
}
const math = await compiler.compile(`#include "lab.h"
volatile double numerator = 21.0;
volatile double denominator = 4.0;
volatile uint64_t count = 5000000000ULL;
int main(void) {
  serialBegin(115200);
  serialPrintInt((int)(numerator / denominator));
  serialWrite(' ');
  serialPrintInt((int)(count / (unsigned)denominator));
  serialWrite('\\n');
  return 0;
}`)
assertArmElf(math.elf)
console.log(`Arithmetic helper firmware: ${math.elf.byteLength} bytes`)
if (process.env.PINLAB_COMPILER_TEST_DIR) {
  await writeFile(`${process.env.PINLAB_COMPILER_TEST_DIR}/arithmetic.elf`, math.elf)
}
let additional = 0
const tracks = ['c-basics/', 'c-basics/solutions/']
for (const name of await readdir(new URL('breadboard/', examples))) tracks.push(`breadboard/${name}/`)
for (const track of tracks) {
  const directory = new URL(track, examples)
  for (const name of (await readdir(directory)).filter(name => name.endsWith('.c'))) {
    const source = await readFile(new URL(name, directory), 'utf8')
    const result = await compiler.compile(source)
    assertArmElf(result.elf)
    additional++
  }
}
console.log(`Additional C course, solutions and breadboard examples: ${additional}`)
const multi = await compiler.compile('#include "example.h"\nint main(void) { return calculate(2); }', {
  'Core/Inc/example.h': 'int calculate(int x);',
  'Core/Src/example.c': '#include "../Inc/example.h"\nint calculate(int x) { return x * 3; }',
})
assertArmElf(multi.elf)
console.log('Multi-file HAL project: OK')
for (const files of [
  {'a.h': '#include "b.h"', 'b.h': '#include "a.h"'},
  {'a.h': '#include "b.h"\n'.repeat(256), 'b.h': 'unsigned int x;'},
  {'a.h': '#include "b.h"\n'.repeat(20), 'b.h': ' '.repeat(120000)},
]) {
  await assert.rejects(compiler.compile('#include "a.h"\nint main(void) {return 0;}', files),
    /recursive|repeated|expanded headers/)
}
console.log('Project header limits: OK')
await assert.rejects(compiler.compile('int main(void) { invalid syntax; }'), /error/i)
console.log('Invalid C returned a compiler error.')
