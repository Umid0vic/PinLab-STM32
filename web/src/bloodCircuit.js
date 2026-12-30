// A single import-free Blood module implements the numerical circuit solver.
// Vite serves it under the same name in dev, native, and static browser builds.
const load = async () => {
  if (import.meta.env?.MODE) {
    const response = await fetch('/blood-model.wasm')
    if (!response.ok) throw Error(`Unable to load the circuit model (${response.status}).`)
    return response.arrayBuffer()
  }
  const { readFile } = await import('node:fs/promises')
  const modelPath = ['..', '..', 'engine', 'blood', 'peripherals.wasm'].join('/')
  return readFile(new URL(modelPath, import.meta.url))
}
const { instance } = await WebAssembly.instantiate(await load())
const model = instance.exports
model.__wasm_call_ctors?.()
const stride = 7

export function simulate(n, edges, caps, steps) {
  const allocations = []
  function allocate(type, length) {
    const size = Math.max(type.BYTES_PER_ELEMENT * length, 8)
    const pointer = model.blood_alloc(size, 16)
    if (!pointer) throw Error('Circuit model buffer allocation failed.')
    allocations.push({ pointer, size })
    return pointer
  }
  const edgeLength = edges.length * stride
  const matrixLength = n * n
  const vectorLength = n + 1
  try {
    const edgePointer = allocate(Float64Array, edgeLength)
    const matrixPointer = allocate(Float64Array, matrixLength)
    const groupPointer = allocate(Uint32Array, vectorLength)
    const valuePointer = allocate(Float64Array, vectorLength)
    const targetPointer = allocate(Float64Array, vectorLength)
    // Creating views after all allocations avoids detached views if WASM grows memory.
    const input = new Float64Array(model.memory.buffer, edgePointer, edgeLength)
    const capacitors = new Set(caps)
    for (const [index, edge] of edges.entries()) {
      input.set([edge.a, edge.b, edge.g, edge.offset, Number(edge.diode), Number(edge.on),
        Number(capacitors.has(edge))], index * stride)
    }
    const ok = model.circuit_simulate(n, steps, edgePointer, edgeLength,
      matrixPointer, matrixLength, groupPointer, vectorLength,
      valuePointer, vectorLength, targetPointer, vectorLength)
    if (!ok) return null
    for (const [index, edge] of edges.entries()) {
      edge.offset = input[index * stride + 3]
      edge.on = input[index * stride + 5] !== 0
    }
    return new Float64Array(model.memory.buffer, valuePointer, vectorLength).slice()
  } finally {
    for (const { pointer, size } of allocations.reverse()) model.blood_free(pointer, size)
  }
}
