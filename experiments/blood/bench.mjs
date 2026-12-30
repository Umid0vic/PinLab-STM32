import { readFileSync } from 'node:fs'
import { benchmark } from './benchmark.mjs'

const oracle = process.argv[2]
if (!oracle) throw new Error('Pass the JSON cases from oracle.py as the first argument.')
const cases = JSON.parse(readFileSync(oracle, 'utf8'))
const bytes = readFileSync(new URL('./gpio.wasm', import.meta.url))
const report = benchmark(bytes, cases)
console.log(`Verified ${report.cases.toLocaleString()} Python GPIO cases and ${report.count.toLocaleString()} batched snapshots.`)
console.log(`Wasm size: ${report.wasmBytes.toLocaleString()} bytes, no imports; ${process.version} ${process.arch}`)
console.table(report.measurements.map(({ name, duration, ratio }) => ({
  name,
  'median ms / 100k': duration.toFixed(2),
  'relative to JS': `${ratio.toFixed(2)}x`,
})))
