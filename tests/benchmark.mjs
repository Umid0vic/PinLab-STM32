import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const target = process.env.PINLAB_URL || 'http://127.0.0.1:3000/'
const baseline = process.env.PINLAB_BASELINE_URL
const runs = Number(process.env.PINLAB_BENCHMARK_RUNS || 5)
const image = (await readFile(new URL('../sample/bluepill.bin', import.meta.url))).toString('base64')
const sourceFile = process.env.PINLAB_BENCHMARK_SOURCE
const build = sourceFile ? { source: await readFile(sourceFile, 'utf8') } : { image }
const median = values => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)]
const browser = await chromium.launch({ executablePath: process.env.PINLAB_CHROMIUM || undefined })

async function sample(url) {
  const context = await browser.newContext()
  try {
    const page = await context.newPage()
    // Load a blank page on the same origin. The application cannot start a
    // second simulator or compile an unrelated example during this test.
    const harness = new URL('benchmark-harness.html', url).href
    await page.route(harness, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
    await page.goto(harness)
    return await page.evaluate(async ({ build }) => {
      const start = performance.now()
      const worker = new Worker('/browser/worker.mjs', { type: 'module' })
      let id = 0
      async function send(path, method, body) {
        const request = ++id
        const data = new TextEncoder().encode(JSON.stringify(body))
        return new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(Error('Benchmark request timed out.')), 120000)
          worker.onmessage = ({ data: result }) => {
            if (result.id !== request) return
            clearTimeout(timeout)
            const body = JSON.parse(new TextDecoder().decode(result.bytes))
            if (result.status !== 200 || result.fatal) reject(Error(body.detail || 'Simulator error.'))
            else resolve(body)
          }
          worker.onerror = event => { clearTimeout(timeout); reject(Error(event.message)) }
          worker.postMessage({ id: request, path, method, data }, [data.buffer])
        })
      }
      try {
        const board = await send('/api/build', 'POST', build)
        const boot = performance.now() - start
        const runStart = performance.now()
        let frame
        let serial = ''
        const levels = new Set()
        let count = 0
        do {
          frame = await send('/api/board/' + board.id, 'POST', { ms: 100, inputs: {} })
          if (frame.error || frame.stopped) throw Error(frame.error || 'Firmware stopped.')
          serial += frame.serial
          levels.add(frame.pins.PB0)
          if (++count > 50) throw Error('Virtual time did not advance.')
        } while (frame.time < 1200)
        return { boot, run: performance.now() - runStart, time: frame.time, count,
          serial, levels: [...levels].sort(), pins: frame.pins }
      } finally { worker.terminate() }
    }, { build })
  } finally { await context.close() }
}

try {
  const results = {}
  for (const [label, url] of [['baseline', baseline], ['current', target]]) {
    if (!url) continue
    const samples = []
    for (let index = 0; index < runs; index++) {
      const result = await sample(url)
      assert.match(result.serial, /LED:? ON/)
      assert.match(result.serial, /LED:? OFF/)
      assert.deepEqual(result.levels, [0, 1])
      samples.push(result)
      console.log(`${label} ${index + 1}: boot ${result.boot.toFixed(1)} ms, run ${result.run.toFixed(1)} ms, virtual ${result.time} ms`)
    }
    results[label] = { boot: median(samples.map(sample => sample.boot)),
      run: median(samples.map(sample => sample.run)) }
    const first = samples[0]
    results[label].output = { time: first.time, count: first.count, serial: first.serial, pins: first.pins }
  }
  if (results.baseline) {
    assert.deepEqual(results.current.output, results.baseline.output)
    console.log(`Boot speed: ${(results.baseline.boot / results.current.boot).toFixed(2)}x`)
    console.log(`Runtime speed: ${(results.baseline.run / results.current.run).toFixed(2)}x`)
  }
  console.table(Object.fromEntries(Object.entries(results).map(([label, row]) => [label,
    { 'median boot ms': row.boot.toFixed(1), 'median simulator ms': row.run.toFixed(1) }])))
} finally { await browser.close() }
