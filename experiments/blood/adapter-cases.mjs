// Generate GPIO cases with the production JavaScript-to-Blood board adapter.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { GPIOA, Peripherals } from '../../engine/js/peripherals.mjs'
import { browserCases } from './benchmark.mjs'

export function adapterCases(bytes) {
  const model = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
  model.__wasm_call_ctors?.()
  const board = new Peripherals(model)
  return browserCases().map(([crl, crh, odr, wired, levels, digital, , bsrr, , brr]) => {
    board.reg[GPIOA] = crl
    board.reg[GPIOA + 4] = crh
    board.reg[GPIOA + 12] = odr
    board.wired[GPIOA] = wired
    board.levels[GPIOA] = levels
    const pins = board.pins(GPIOA, Boolean(digital))
    board.gpioWrite(GPIOA, 16, bsrr, 0xFFFFFFFF)
    const setReset = board.reg[GPIOA + 12]
    board.reg[GPIOA + 12] = odr
    board.gpioWrite(GPIOA, 20, brr, 0xFFFFFFFF)
    const reset = board.reg[GPIOA + 12]
    return [crl, crh, odr, wired, levels, digital, pins, bsrr, setReset, brr, reset]
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const bytes = readFileSync(new URL('../../engine/blood/peripherals.wasm', import.meta.url))
  console.log(JSON.stringify(adapterCases(bytes)))
}
