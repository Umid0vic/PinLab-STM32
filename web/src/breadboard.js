import { pins as headers } from './wiring.js'
import { solve } from './network.js'

export const palette = {
  blue: '#1865c4',
  red: '#da353b',
  black: '#212a51',
  orange: '#f67a0b',
  green: '#0a9377',
  purple: '#8559cc',
}
export const ledColors = {
  red: '#e33b2c',
  yellow: '#ffbf16',
  green: '#16b372',
  blue: '#3183fa',
  white: '#f8fbff',
}
export const components = {
  wire: { name: 'Jumper wire', short: 'Wire', prefix: 'W', color: 'blue' },
  resistor: {
    name: 'Resistor',
    prefix: 'R',
    value: 330,
    span: 4,
    unit: 'Ω',
    min: 0.1,
    max: 10000000,
    values: [100, 220, 330, 470, 1000, 4700, 10000, 47000, 100000, 1000000],
  },
  led: { name: 'LED', prefix: 'D', color: 'red', span: 2, labels: ['A', 'K'] },
  capacitor: {
    name: 'Capacitor',
    prefix: 'C',
    value: 100,
    span: 2,
    unit: 'µF',
    min: 0.0001,
    max: 100000,
    values: [0.001, 0.01, 0.1, 1, 10, 47, 100, 220, 470, 1000, 2200],
    labels: ['+', '−'],
  },
  button: { name: 'Push button', short: 'Button', prefix: 'SW', value: 0, span: 2 },
  switch: { name: 'Switch', prefix: 'SW', value: 0, span: 3 },
  pot: {
    name: 'Potentiometer',
    short: 'Pot',
    prefix: 'RV',
    value: 50,
    span: 4,
    labels: ['A', 'W', 'B'],
  },
  ldr: { name: 'Photoresistor', short: 'LDR', prefix: 'LDR', value: 50, span: 2 },
  diode: { name: 'Diode', prefix: 'D', span: 3, labels: ['A', 'K'] },
}
export const MAX_PARTS = 100
export const boardX = 100,
  boardY = -220
// The holes in each bank share a five-point spring clip. Power rails run
// end to end independently and are unpowered until you hook them up.
export const rows = ['T+', 'T-', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'B+', 'B-']
const ys = [25, 45, 90, 110, 130, 150, 170, 230, 250, 270, 290, 310, 355, 375]
export const holes = rows.flatMap((row, r) =>
  Array.from({ length: 30 }, (_, i) => {
    const col = i + 1
    const strip = row.length === 2 ? row : (r < 7 ? 'A' : 'F') + col
    return { id: row + col, node: strip, x: 40 + i * 20, y: ys[r], r, col, row }
  }),
)
export const ports = headers.map(({ name, id, i, side }) => ({
  id,
  name,
  node: name,
  header: true,
  x: boardX + 21 + 22 * i,
  y: boardY + (side === 'right' ? 13 : 167),
  top: side === 'right',
}))
export const sockets = [...ports, ...holes]
export const socket = Object.fromEntries(sockets.map((h) => [h.id, h]))
export const endpointName = (id) => socket[id]?.name ?? id
export function prepareCircuit(parts, frame) {
  const edges = parts.map((p) => ({ ...p, nodes: p.pins.map((id) => socket[id].node) }))
  const drivers = [
    { node: '3V3', name: '3V3', voltage: 3.3, resistance: 0.1 },
    { node: '5V', name: '5V', voltage: 5, resistance: 0.1 },
    { node: 'GND', name: 'GND', voltage: 0, resistance: 0.1 },
  ]
  const connected = new Set(edges.flatMap((p) => p.nodes))
  for (const [name, mode] of Object.entries(frame?.drivers ?? {})) {
    if (!connected.has(name)) continue
    const pull = mode === 'pullup' || mode === 'pulldown'
    if (!pull && !['high', 'low', 'pwm'].includes(mode)) continue
    const voltage =
      mode === 'pwm' ? (3.3 * frame.duty) / 100 : mode === 'high' || mode === 'pullup' ? 3.3 : 0
    drivers.push({ name, node: name, voltage, resistance: pull ? 40000 : 30 })
  }
  return { parts: edges, drivers }
}

export function simulate(parts, frame, memory = {}, dt = 0.05) {
  const circuit = prepareCircuit(parts, frame)
  const result = solve(circuit.parts, circuit.drivers, memory, dt)
  const patches = {},
    voltages = {}
  const floating = new Set(result.floating)
  const warnings = [...result.warnings]
  const used = new Set(parts.flatMap((part) => part.pins))
  for (const h of sockets) {
    let v = floating.has(h.node) ? undefined : result.volts[h.node]
    if (h.header && !used.has(h.id) && frame?.drivers?.[h.name]) {
      const mode = frame.drivers[h.name]
      if (['high', 'low', 'pwm', 'pullup', 'pulldown'].includes(mode))
        v = mode === 'pwm' ? (3.3 * frame.duty) / 100 : mode === 'high' || mode === 'pullup' ? 3.3 : 0
    }
    if (!Number.isFinite(v)) continue
    voltages[h.id] = v
    if (h.header && used.has(h.id) && /^P[ABC]/.test(h.id)) {
      patches[h.id] = Math.max(0, Math.min(4095, Math.round((v / 3.3) * 4095)))
      if (v > 3.6 || v < -0.3)
        warnings.push(h.name + ' is outside the 3.3 V logic range. Check the supply.')
    }
  }
  for (const p of circuit.parts) {
    if (p.kind === 'wire') continue
    if (p.nodes[0] === p.nodes.at(-1)) warnings.push(p.id + ' has both ends on the same strip.')
  }
  return { ...result, voltages, patches, warnings: [...new Set(warnings)] }
}

export function partLabel(p) {
  if (p.kind === 'resistor')
    return p.value >= 1e6
      ? p.value / 1e6 + ' MΩ'
      : p.value >= 1000
        ? p.value / 1000 + ' kΩ'
        : p.value + ' Ω'
  if (p.kind === 'capacitor') return p.value < 1 ? p.value * 1000 + ' nF' : p.value + ' µF'
  if (p.kind === 'pot' || p.kind === 'ldr') return p.value + '%'
  if (p.kind === 'button' || p.kind === 'switch') return p.value ? 'Closed' : 'Open'
  return components[p.kind].short ?? components[p.kind].name
}

export function newPart(parts, kind, pins, options = {}) {
  const c = components[kind]
  let i = 1
  while (parts.some((p) => p.id === c.prefix + i)) i++
  const p = { id: c.prefix + i, kind, pins }
  if (c.value != null) p.value = options.value ?? c.value
  if (c.color) {
    let color = c.color
    if (kind === 'wire') {
      const terminals = pins.map((pin) => socket[pin]?.node)
      if (terminals.includes('GND')) color = 'black'
      else if (terminals.some((node) => node === '3V3' || node === '5V')) color = 'red'
      else if (terminals.some((node) => node?.endsWith('-'))) color = 'black'
      else if (terminals.some((node) => node?.endsWith('+'))) color = 'red'
    }
    p.color = options.color ?? color
  }
  return p
}

export function footprint(kind, id, other, rotate = 0) {
  const start = socket[id]
  if (!start) return []
  if (kind === 'wire') return other ? [id, other] : [id]
  if (start.header) return []
  const n = components[kind].span
  if (!other) {
    const [dc, dr] = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ][rotate]
    for (const dir of [1, -1]) {
      const row = rows[start.r + dir * dr * n],
        col = start.col + dir * dc * n
      if (row && col > 0 && col <= 30) {
        other = row + col
        break
      }
    }
  }
  const end = socket[other]
  if (!end || end.header || end === start || (start.x !== end.x && start.y !== end.y)) return []
  if (kind === 'pot') {
    const mid = holes.find((h) => h.x === (start.x + end.x) / 2 && h.y === (start.y + end.y) / 2)
    if (!mid || Math.hypot(end.x - start.x, end.y - start.y) < 60) return []
    return [id, mid.id, other]
  }
  return [id, other]
}

export function validatePart(parts, p) {
  if (parts.length >= MAX_PARTS) return 'This board holds up to ' + MAX_PARTS + ' parts and jumpers.'
  if (
    !p ||
    typeof p.kind !== 'string' ||
    !Object.hasOwn(components, p.kind) ||
    !Array.isArray(p.pins) ||
    p.pins.length !== (p.kind === 'pot' ? 3 : 2) ||
    !p.pins.every((id) => typeof id === 'string' && Object.hasOwn(socket, id))
  )
    return 'Choose two valid sockets.'
  const [a, b] = [p.pins[0], p.pins.at(-1)]
  if (a === b) return 'Choose a different socket.'
  if (p.kind === 'wire') {
    if (parts.some((q) => q.kind === 'wire' && q.pins.includes(a) && q.pins.includes(b)))
      return 'This jumper is already in place.'
  } else {
    if (p.pins.some((id) => socket[id].header))
      return 'Place components in the breadboard and use jumpers to reach the STM32.'
    const fit = footprint(p.kind, a, b)
    if (!fit.length || fit.some((id, i) => p.pins[i] !== id))
      return p.kind === 'pot'
        ? 'Use three evenly spaced holes in a straight line.'
        : 'Line up the leads horizontally or vertically.'
  }
  const occupied = parts.flatMap((q) => q.pins)
  for (const id of p.pins)
    if (!socket[id].header && occupied.includes(id))
      return id + ' is occupied. Use a free hole on the same strip.'
  return ''
}

export function readCircuit(text) {
  const data = JSON.parse(text)
  if (data?.format !== 'PinLab/1' || !Array.isArray(data.parts) || data.parts.length > MAX_PARTS)
    throw Error('Choose a PinLab breadboard JSON file.')
  const parts = []
  for (const item of data.parts) {
    const error = validatePart(parts, item)
    if (error) throw Error(error)
    const p = newPart(parts, item.kind, item.pins)
    const c = components[item.kind]
    if (c.value != null) {
      if (!Number.isFinite(item.value) || item.value < (c.min ?? 0) || item.value > (c.max ?? 100))
        throw Error('Invalid component value.')
      if ((p.kind === 'switch' || p.kind === 'button') && ![0, 1].includes(item.value))
        throw Error('Invalid switch position.')
      p.value = p.kind === 'button' ? 0 : item.value
    }
    if (c.color && item.color !== undefined) {
      if (
        typeof item.color !== 'string' ||
        !Object.hasOwn(item.kind === 'wire' ? palette : ledColors, item.color)
      )
        throw Error('Invalid color.')
      p.color = item.color
    }
    if (
      typeof item.id === 'string' &&
      /^[A-Z]{1,4}[1-9]\d{0,3}$/.test(item.id) &&
      !parts.some((q) => q.id === item.id)
    )
      p.id = item.id
    parts.push(p)
  }
  return parts
}
