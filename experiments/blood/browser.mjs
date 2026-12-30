import { benchmark, browserCases } from './benchmark.mjs'

const button = document.querySelector('#run')
const status = document.querySelector('#status')
const results = document.querySelector('#results')

button.addEventListener('click', async () => {
  button.disabled = true
  results.hidden = true
  status.textContent = 'Load WebAssembly and compare outputs…'
  try {
    const response = await fetch('../blood-model.wasm')
    if (!response.ok) throw new Error(`WebAssembly request failed (${response.status})`)
    const report = benchmark(await response.arrayBuffer(), browserCases())
    const rows = report.measurements.map(({ name, duration, ratio }) => {
      const row = document.createElement('tr')
      for (const text of [name, `${duration.toFixed(2)} ms`, `${ratio.toFixed(2)}×`]) {
        const cell = document.createElement('td')
        cell.textContent = text
        row.append(cell)
      }
      return row
    })
    results.tBodies[0].replaceChildren(...rows)
    results.hidden = false
    status.textContent = `Pass · ${report.cases.toLocaleString()} GPIO cases · ${report.count.toLocaleString()} snapshots · ${report.wasmBytes.toLocaleString()} bytes of WebAssembly`
  } catch (error) {
    status.textContent = error.message
  } finally {
    button.disabled = false
  }
})
