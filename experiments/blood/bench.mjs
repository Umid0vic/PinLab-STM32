import { readFileSync } from 'node:fs'
import { benchmark, browserCases } from './benchmark.mjs'

const adapterCases = process.argv[2]
const cases = adapterCases ? JSON.parse(readFileSync(adapterCases, 'utf8')) : browserCases()
const bytes = readFileSync(new URL('../../engine/blood/peripherals.wasm', import.meta.url))
const report = benchmark(bytes, cases)
console.log(`Verified ${report.cases.toLocaleString()} GPIO cases and ${report.count.toLocaleString()} batched snapshots.`)
console.log(`Wasm size: ${report.wasmBytes.toLocaleString()} bytes, no imports; ${process.version} ${process.arch}`)
console.table(report.measurements.map(({ name, duration, ratio }) => ({
  name,
  'median ms / 100k': duration.toFixed(2),
  'relative to JS': `${ratio.toFixed(2)}x`,
})))
