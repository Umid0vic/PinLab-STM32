// The production Blood module has no imports or host capabilities. The same
// bytes run in Wasmtime for native PinLab and WebAssembly in the browser.
export async function installBloodBridge(pyodide, bytes) {
  const { instance } = await WebAssembly.instantiate(bytes)
  const exports = instance.exports
  exports.__wasm_call_ctors?.()
  pyodide.registerJsModule('pinlab_blood', {
    invoke(name, wideMask, ...args) {
      const model = exports[name]
      if (typeof model !== 'function') throw Error(`Missing Blood model export: ${name}`)
      return model(...args.map((value, index) => wideMask & (1 << index)
        ? BigInt.asIntN(64, BigInt(value)) : Number(value) | 0))
    },
  })
}
