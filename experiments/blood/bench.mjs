import { readFileSync } from 'node:fs'
import { benchmark } from './benchmark.mjs'
import { adapterCases } from './adapter-cases.mjs'

const caseFile = process.argv[2]
const bytes = readFileSync(new URL('../../engine/blood/peripherals.wasm', import.meta.url))
const cases = caseFile ? JSON.parse(readFileSync(caseFile, 'utf8')) : adapterCases(bytes)
const report = benchmark(bytes, cases)
console.log(`Verified ${report.cases.toLocaleString()} GPIO adapter cases and ${report.count.toLocaleString()} batched snapshots.`)
console.log(`Wasm size: ${report.wasmBytes.toLocaleString()} bytes, no imports; ${process.version} ${process.arch}`)
console.table(report.measurements.map(({ name, duration, ratio }) => ({
  name,
  'median ms / 100k': duration.toFixed(2),
  'relative to JS': `${ratio.toFixed(2)}x`,
})))
