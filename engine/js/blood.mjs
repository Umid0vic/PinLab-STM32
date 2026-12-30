// Blood uses unsigned words and packs model results into WASM i64 values.
// JavaScript receives i32/i64 values as signed Number/BigInt, respectively.
export function lowWord(value) {
  return Number(value & 0xFFFFFFFFn)
}

export function highWord(value) {
  return Number((value >> 32n) & 0xFFFFFFFFn)
}

export function roundEven(value) {
  const floor = Math.floor(value)
  const fraction = value - floor
  if (fraction === 0.5) return floor + (floor & 1)
  return Math.round(value)
}

// Model registers reset to zero unless the board sets a different value.
export function registerBank() {
  return new Proxy(Object.create(null), {
    get(target, address) {
      return target[address] ?? 0
    },
    set(target, address, value) {
      target[address] = value >>> 0
      return true
    },
  })
}
