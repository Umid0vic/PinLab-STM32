// Voltages are relative to the drivers' common reference. Each two-terminal
// branch follows I = g * (Va - Vb - offset), positive from pin A to pin B.
// A diode carries that current only above its knee. These are representative
// room-temperature knees (V) and incremental resistances (ohms), not ratings.
const LED = new Map([
  ['red', [1.75, 18]],
  ['yellow', [1.9, 20]],
  ['green', [2.05, 25]],
  ['blue', [2.75, 25]],
  ['white', [2.8, 23]],
])
const clamp = (x, min, max, fallback = min) =>
  Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : fallback
const voltage = (e, v) => v[e.a] - v[e.b]
const current = (e, v) => {
  const amps = (voltage(e, v) - e.offset) * e.g
  return e.diode ? Math.max(0, amps) : amps
}

class Groups {
  constructor(count) {
    this.parent = Int32Array.from({ length: count }, (_, i) => i)
  }
  find(i) {
    const p = this.parent
    while (i !== p[i]) {
      p[i] = p[p[i]]
      i = p[i]
    }
    return i
  }
  join(i, j) {
    const a = this.find(i)
    const b = this.find(j)
    this.parent[Math.max(a, b)] = Math.min(a, b)
    return a !== b
  }
}

// Factor the symmetric conductance matrix once per set of conducting
// diodes. Capacitor substeps then update only the right-hand side.
function factor(n, edges) {
  const matrix = new Float64Array(n * n)
  const groups = new Groups(n + 1)
  for (const { a, b, g, on } of edges) {
    if (!on || a === b) continue
    groups.join(a, b)
    matrix[a * n + a] += g
    if (b === n) continue // A driver references ground, the last (known) node.
    matrix[b * n + b] += g
    matrix[Math.max(a, b) * n + Math.min(a, b)] -= g
  }
  // Choose one arbitrary zero per isolated island. No leakage resistor
  // is needed on a driven net, even for very weak pulls or long RC times.
  for (let i = 0; i < n; i++) {
    if (groups.join(i, n)) matrix[i * n + i] += 1
  }

  // In-place LDLᵀ. The descending row order keeps the rest of each
  // column available until its multipliers have all been calculated.
  for (let k = 0; k < n; k++) {
    const pivot = matrix[k * n + k]
    if (!(pivot > 0)) return null
    for (let i = n - 1; i > k; i--) {
      const row = i * n
      if (!matrix[row + k]) continue
      const scale = matrix[row + k] / pivot
      for (let j = k + 1; j <= i; j++) matrix[row + j] -= scale * matrix[j * n + k]
      matrix[row + k] = scale
    }
  }
  return (v) => {
    v.fill(0)
    for (const { a, b, g, on, offset } of edges) {
      if (!on || !offset || a === b) continue
      v[a] += g * offset
      if (b !== n) v[b] -= g * offset
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < i; j++) v[i] -= matrix[i * n + j] * v[j]
    }
    for (let i = n - 1; i >= 0; i--) {
      v[i] /= matrix[i * n + i]
      for (let j = i + 1; j < n; j++) v[i] -= matrix[j * n + i] * v[j]
    }
    return v.every(Number.isFinite)
  }
}

// A full Newton step may turn several junctions on and off together.
// Minimize the convex circuit energy along the step if it overshoots.
function damping(edges, start, end) {
  let intercept = 0
  let slope = 0
  const junctions = []
  for (const e of edges) {
    const before = voltage(e, start)
    const change = voltage(e, end) - before
    if (e.diode) junctions.push([before - e.offset, change, e.g * change])
    else {
      intercept += (before - e.offset) * change * e.g
      slope += change * change * e.g
    }
  }
  function derivative(t) {
    let d = intercept + t * slope
    for (const [gap, delta, scale] of junctions) d += scale * Math.max(0, gap + t * delta)
    return d
  }
  if (derivative(1) <= 0) return 1
  let lo = 0
  let hi = 1
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2
    if (derivative(mid) > 0) hi = mid
    else lo = mid
  }
  return hi
}

function simulate(n, edges, caps, steps) {
  const v = new Float64Array(n + 1)
  const target = new Float64Array(n + 1)
  const junctions = edges.filter((e) => e.diode)
  let linear
  // Bound work even for contradictory or nearly singular arrangements.
  let remaining = steps + 64
  for (let step = 0; step < steps; step++) {
    if (step) for (const cap of caps) cap.offset = voltage(cap, v)
    for (;;) {
      if (--remaining < 0) return null
      linear ??= factor(n, edges)
      if (!linear || !linear(target)) return null
      const inconsistent = junctions.some((e) => {
        const gap = voltage(e, target) - e.offset
        // A floating lead can sit exactly at the knee. Ignore round-off
        // from the high conductance of a paused capacitor on that lead.
        return e.on ? gap < -1e-7 : gap > 1e-7
      })
      if (!inconsistent) {
        v.set(target)
        break
      }
      const t = damping(edges, v, target)
      for (let i = 0; i < n; i++) v[i] += t * (target[i] - v[i])
      for (const e of junctions) e.on = voltage(e, v) > e.offset
      linear = null
    }
  }
  return v
}

// KCL recovers currents through the ideal connections after collapsing
// them for the voltage solve. In an ideal wire loop the individual currents
// are indeterminate, so use a spanning tree and assign redundant links zero.
function wireCurrents(tree, balance) {
  const seen = new Set()
  const order = []
  for (let root = 0; root < tree.length; root++) {
    if (seen.has(root) || !tree[root].length) continue
    seen.add(root)
    const todo = [root]
    while (todo.length) {
      const from = todo.pop()
      for (const [to, wire] of tree[from]) {
        if (seen.has(to)) continue
        seen.add(to)
        todo.push(to)
        order.push([from, to, wire])
      }
    }
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const [parent, child, wire] = order[i]
    wire.amps = wire.pins[0] === child ? balance[child] : -balance[child]
    balance[parent] += balance[child]
  }
}

function failure(message) {
  return {
    volts: {},
    readings: {},
    currents: {},
    warnings: [message],
    connected: {},
    floating: [],
    memory: {},
  }
}

/**
 * Advance a low-voltage circuit by dt seconds. Pass the returned memory
 * into the next call for capacitor continuity. dt=0 holds stored charge.
 * Drivers are Thevenin sources. Their reported current is positive when
 * sourcing the circuit, negative when sinking. No input object is mutated.
 */
export function solve(parts, drivers, memory = {}, dt = 0.05) {
  if (!Array.isArray(parts) || !Array.isArray(drivers)) return failure('Check the circuit connections.')
  if (parts.length > 256 || drivers.length > 128)
    return failure('Too many parts or sources to simulate.')
  for (const p of parts) {
    if (
      !Array.isArray(p?.nodes) ||
      p.nodes.length !== (p.kind === 'pot' ? 3 : 2) ||
      p.nodes.some((node) => node == null)
    )
      return failure('Check the connections on ' + (p?.id ?? 'the component') + '.')
  }
  if (drivers.some((d) => d?.node == null)) return failure('Check the source connections.')
  const names = [...new Set([...parts.flatMap((p) => p.nodes), ...drivers.map((d) => d.node)])].sort()
  const index = new Map(names.map((name, i) => [name, i]))
  const groups = new Groups(names.length)
  const tree = names.map(() => [])
  const devices = parts.map(({ id, kind, value, nodes, color }) => ({
    id,
    kind,
    value,
    color,
    pins: nodes.map((node) => index.get(node)),
    amps: 0,
  }))
  for (const device of devices) {
    const { kind, value, pins } = device
    if (kind === 'wire' || ((kind === 'switch' || kind === 'button') && Number(value) === 1)) {
      const [a, b] = pins
      if (groups.join(a, b)) {
        tree[a].push([b, device])
        tree[b].push([a, device])
      }
    }
  }
  const roots = names.map((_, i) => groups.find(i))
  const rows = new Map([...new Set(roots)].map((root, i) => [root, i]))
  const row = roots.map((root) => rows.get(root))
  const n = rows.size
  if (n > 384) return failure('Too many separate nodes to simulate.')

  const edges = []
  const caps = []
  const sources = []
  const warnings = []
  const seconds = clamp(dt, 0, 3600)
  const steps = seconds && devices.some((d) => d.kind === 'capacitor') ? 32 : 1
  function branch(from, to, g, offset = 0, diode = false) {
    const e = { from, to, a: row[from], b: to === -1 ? n : row[to], g, offset, diode, on: !diode }
    edges.push(e)
    return e
  }
  for (const { name, node, voltage, resistance } of drivers) {
    const pin = index.get(node)
    const ohms = clamp(resistance, 0.001, 1e9, 0.1)
    const edge = branch(pin, -1, 1 / ohms, clamp(voltage, -1000, 1000, 0))
    sources.push({ name: name ?? node, ohms, edge })
  }
  for (const d of devices) {
    const [a, b, c] = d.pins
    switch (d.kind) {
      case 'resistor':
        d.edge = branch(a, b, 1 / clamp(d.value, 0.001, 1e9, 1000))
        break
      case 'ldr':
        // 100 kΩ in the dark, 10 kΩ at half light and 1 kΩ at full light.
        d.edge = branch(a, b, 1 / 10 ** (5 - 0.02 * clamp(d.value, 0, 100)))
        break
      case 'pot': {
        // [A, wiper, B]. At 100% the wiper meets A, at 0% it meets B.
        const position = clamp(d.value, 0, 100, 50)
        d.edge = branch(a, b, 1 / Math.max(0.001, (100 - position) * 100))
        branch(b, c, 1 / Math.max(0.001, position * 100))
        break
      }
      case 'capacitor': {
        const farads = clamp(d.value, 1e-6, 1e6, 1) * 1e-6
        const previous = clamp(memory?.[d.id], -1e6, 1e6, 0)
        // Backward Euler companion model. A small series resistance bounds
        // conductance when paused while keeping memory exactly unchanged.
        const g = seconds ? Math.min(1e5, (farads * steps) / seconds) : 1e5
        d.edge = branch(a, b, g, previous)
        caps.push(d.edge)
        break
      }
      case 'led':
      case 'diode': {
        const [knee, ohms] = d.kind === 'led' ? (LED.get(d.color) ?? LED.get('red')) : [0.62, 8]
        d.edge = branch(a, b, 1 / ohms, knee, true)
        break
      }
    }
  }

  const v = simulate(n, edges, caps, steps)
  if (!v) return failure('Circuit did not settle. Check for conflicting sources and shorts.')
  const references = new Groups(n + 1)
  const balance = new Float64Array(names.length)
  for (const edge of edges) {
    const amps = current(edge, v)
    if (!edge.diode || amps > 1e-9) references.join(edge.a, edge.b)
    balance[edge.from] -= amps
    if (edge.to !== -1) balance[edge.to] += amps
  }
  wireCurrents(tree, balance)

  const supplies = new Map()
  const shorts = new Set()
  const currents = new Map()
  for (const source of sources) {
    const { name, ohms, edge } = source
    currents.set(name, (currents.get(name) || 0) - current(edge, v))
    if (ohms > 100) continue
    const other = supplies.get(edge.a)
    if (other && Math.abs(other.edge.offset - edge.offset) > 0.1 && !shorts.has(edge.a)) {
      warnings.push('Short between ' + other.name + ' and ' + name + '. Remove the direct link.')
      shorts.add(edge.a)
    } else supplies.set(edge.a, source)
  }
  for (const { name, ohms, edge } of sources) {
    const amps = Math.abs(current(edge, v))
    if (!shorts.has(edge.a) && amps > (ohms >= 5 ? 0.02 : 0.1)) {
      warnings.push(name + ' overcurrent (' + Math.round(amps * 1000) + ' mA). Reduce the load.')
    }
  }

  const state = new Map()
  const readings = new Map()
  const driven = (r) => references.find(r) === references.find(n)
  for (const { id, kind, pins, edge, amps } of devices) {
    const [a, b, c] = pins.map((pin) => row[pin])
    const drop = kind === 'pot' ? v[b] - v[c] : v[a] - v[b]
    const flow = edge ? current(edge, v) : amps
    let brightness = 0
    if (kind === 'capacitor') {
      state.set(id, seconds ? drop : edge.offset)
      if (drop < -0.1 && driven(a) && driven(b))
        warnings.push(id + ' has reverse voltage. Swap the polarized capacitor leads.')
    }
    if (kind === 'led') {
      brightness = Math.round(100 * Math.sqrt(Math.min(1, flow / 0.015)))
      if (flow > 0.02 || (flow > 1e-6 && supplies.has(a) && supplies.has(b))) {
        warnings.push(id + ' needs current limiting. Try a 330 Ω series resistor.')
      } else if (drop < -0.5 && driven(a) && driven(b)) {
        warnings.push(id + ' is reversed. Swap its leads.')
      }
    }
    if (kind === 'resistor' && drop * flow > 0.25) warnings.push(id + ' dissipates more than ¼ W.')
    readings.set(id, { voltage: drop, current: flow, brightness })
  }
  return {
    volts: Object.fromEntries(names.map((name, i) => [name, v[row[i]]])),
    connected: Object.fromEntries(names.map((name, i) => [name, names[roots[i]]])),
    floating: names.filter((_, i) => !driven(row[i])),
    readings: Object.fromEntries(readings),
    currents: Object.fromEntries(currents),
    warnings,
    memory: Object.fromEntries(state),
  }
}
