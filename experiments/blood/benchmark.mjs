export function gpioLevels(crl, crh, odr, wired, levels, digital) {
  let bits = levels & 65535
  for (let n = 0; n < 16; n++) {
    const mode = ((n < 8 ? crl : crh) >>> (4 * (n & 7))) & 15
    const mask = 1 << n
    if ((mode & 3) || (mode === 8 && !(wired & mask))) {
      bits = (bits & ~mask) | (odr & mask)
    }
    if (digital && mode === 0) bits &= ~mask
  }
  return bits
}

function gpioBsrr(odr, bsrr) {
  return ((odr & ~(bsrr >>> 16)) | (bsrr & 65535)) & 65535
}

function gpioBrr(odr, brr) {
  return (odr & ~brr) & 65535
}

function equal(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`)
}

function checkOutput(output, expected) {
  equal(output.length, expected.length, 'Number of snapshots')
  for (let i = 0; i < expected.length; i++) equal(output[i], expected[i], `Snapshot ${i}`)
}

// The JavaScript reference is independent of the production Blood module.
// The CLI checks the same fixed input sequence through the production board adapter.
export function browserCases() {
  let seed = 78313
  function next() {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return seed >>> 0
  }
  return Array.from({ length: 8192 }, () => {
    const crl = next(), crh = next(), odr = next() & 65535
    const wired = next() & 65535, levels = next() & 65535, digital = next() & 1
    const bsrr = next(), brr = next() & 65535
    return [crl, crh, odr, wired, levels, digital,
      gpioLevels(crl, crh, odr, wired, levels, digital),
      bsrr, gpioBsrr(odr, bsrr),
      brr, gpioBrr(odr, brr)]
  })
}

export function benchmark(bytes, cases) {
  const module = new WebAssembly.Module(bytes)
  equal(WebAssembly.Module.imports(module).length, 0, 'WebAssembly imports')
  const wasm = new WebAssembly.Instance(module).exports
  wasm.__wasm_call_ctors?.()

  for (const [crl, crh, odr, wired, levels, digital, pins, bsrr, setReset, brr, reset] of cases) {
    equal(gpioLevels(crl, crh, odr, wired, levels, digital), pins, 'JS pin levels')
    equal(wasm.gpio_levels(crl, crh, odr, wired, levels, digital), pins, 'Blood pin levels')
    equal(gpioBsrr(odr, bsrr), setReset, 'JS BSRR')
    equal(wasm.gpio_bsrr(odr, bsrr), setReset, 'Blood BSRR')
    equal(gpioBrr(odr, brr), reset, 'JS BRR')
    equal(wasm.gpio_brr(odr, brr), reset, 'Blood BRR')
  }

  const count = 100_000
  const input = new Uint32Array(count * 6)
  const checked = new Uint32Array(count)
  for (let i = 0; i < count; i++) {
    const sample = cases[i % cases.length]
    input.set(sample.slice(0, 6), i * 6)
    checked[i] = sample[6]
  }
  const jsOutput = new Uint32Array(count)
  const wasmOutput = new Uint32Array(count)
  const ip = wasm.blood_alloc(input.byteLength, 16)
  const op = wasm.blood_alloc(wasmOutput.byteLength, 16)
  if (!ip || !op) throw new Error('WebAssembly buffer allocation failed')
  const inputView = new Uint32Array(wasm.memory.buffer, ip, input.length)
  const outputView = new Uint32Array(wasm.memory.buffer, op, count)
  inputView.set(input)

  function scalar(fn, target) {
    for (let i = 0; i < count; i++) {
      const j = i * 6
      target[i] = fn(input[j], input[j + 1], input[j + 2], input[j + 3], input[j + 4], input[j + 5])
    }
  }
  function batch() {
    equal(wasm.gpio_batch(ip, input.length, op, count), 1, 'Batch result')
  }
  function batchWithCopy() {
    inputView.set(input)
    batch()
    wasmOutput.set(outputView)
  }

  try {
    equal(wasm.gpio_batch(ip, input.length - 1, op, count), 0, 'Reject invalid batch')
    scalar(gpioLevels, jsOutput)
    checkOutput(jsOutput, checked)
    scalar(wasm.gpio_levels, wasmOutput)
    checkOutput(wasmOutput, checked)
    batchWithCopy()
    checkOutput(wasmOutput, checked)

    const runners = [
      ['JS scalar', () => scalar(gpioLevels, jsOutput)],
      ['Blood wasm scalar', () => scalar(wasm.gpio_levels, wasmOutput)],
      ['Blood wasm batch (kernel only)', batch],
      ['Blood wasm batch (with copies)', batchWithCopy],
    ]
    const measurements = new Map(runners.map(([name]) => [name, []]))
    for (let i = 0; i < 5; i++) runners.forEach(([, run]) => run())
    for (let i = 0; i < 9; i++) {
      for (let r = 0; r < runners.length; r++) {
        const [name, run] = runners[(i + r) % runners.length]
        const start = performance.now()
        run()
        measurements.get(name).push(performance.now() - start)
      }
    }
    const medians = [...measurements].map(([name, values]) => [name, values.sort((a, b) => a - b)[4]])
    const baseline = medians[0][1]
    return {
      wasmBytes: bytes.byteLength,
      cases: cases.length,
      count,
      measurements: medians.map(([name, duration]) => ({ name, duration, ratio: baseline / duration })),
    }
  } finally {
    wasm.blood_free(ip, input.byteLength)
    wasm.blood_free(op, wasmOutput.byteLength)
  }
}
