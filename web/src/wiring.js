import { adc, catalog, inputs } from './hardware.js'

// Facing the component side, with the USB socket on the left.
export const topPins = [
  'VBAT',
  'PC13',
  'PC14',
  'PC15',
  'PA0',
  'PA1',
  'PA2',
  'PA3',
  'PA4',
  'PA5',
  'PA6',
  'PA7',
  'PB0',
  'PB1',
  'PB10',
  'PB11',
  'RST',
  '3V3',
  'GND',
  'GND',
].reverse()
export const bottomPins = [
  'PB12',
  'PB13',
  'PB14',
  'PB15',
  'PA8',
  'PA9',
  'PA10',
  'PA11',
  'PA12',
  'PA15',
  'PB3',
  'PB4',
  'PB5',
  'PB6',
  'PB7',
  'PB8',
  'PB9',
  '5V',
  'GND',
  '3V3',
]

// Keep the connector legends and their wiring endpoints in the same order.
export const headers = {
  led: [
    ['A', 'PB0'],
    ['K', 'GND'],
  ],
  distance: [
    ['–', 'GND'],
    ['+', '5V'],
    ['EC', 'PB7'],
    ['TR', 'PB6'],
  ],
  tmp102: [
    ['GND', 'GND'],
    ['3V3', '3V3'],
    ['SDA', 'PB7'],
    ['SCL', 'PB6'],
  ],
  mcp3008: [
    ['GND', 'GND'],
    ['3V3', '3V3'],
    ['MOSI', 'PA7'],
    ['MISO', 'PA6'],
    ['SCK', 'PA5'],
    ['CS', 'PA4'],
  ],
}
export function contacts({ kind, pin }) {
  const rows = headers[kind] ?? [
    ['S', pin],
    ['+', '3V3'],
    ['–', 'GND'],
  ]
  const pitch = rows.length === 6 ? 12 : rows.length === 4 ? 18 : 22
  return rows.map(([label, pad], i) => ({ label, pad, y: (i - (rows.length - 1) / 2) * pitch }))
}

// Repeated rails are electrically equivalent, but the drawing needs to remember
// which physical socket the user chose. The first two grounds are on the right.
export const pins = [topPins, bottomPins].flatMap((row, bank) =>
  row.map((name, i) => ({
    name,
    i,
    side: bank ? 'left' : 'right',
    id: name === 'GND' ? (bank ? 'GND3' : i ? 'GND2' : 'GND') : name === '3V3' && bank ? '3V3B' : name,
  })),
)
const physical = Object.fromEntries(pins.map((p) => [p.id, p.name]))
const gpio = /^P[ABC]\d+$/
const analog = /^P(A[0-7]|B[01])$/
const parts = (sensors) => [...sensors, { kind: 'led', pin: 'PB0' }]
const recommended = (s, pad) => (pad === 'GND' && s.kind !== 'led' ? 'GND2' : pad)

export function defaultLinks(sensors) {
  return Object.fromEntries(
    parts(sensors).map((s) => [
      s.kind,
      Object.fromEntries(contacts(s).map(({ label, pad }) => [label, recommended(s, pad)])),
    ]),
  )
}

function check(s, { label, pad }, pin, counts) {
  if (!pin) return 'Open terminal'
  if (counts.get(pin) > 1 && gpio.test(pin)) return pin + ' is already in use'
  if (label === 'S' && catalog[s.kind].pin === 'PA0')
    return analog.test(pin) ? '' : 'Use an ADC input on PA0–PA7 or PB0–PB1'
  if (label === 'S' || label === 'A') return gpio.test(pin) ? '' : 'Choose a GPIO pin'
  return pin === pad ? '' : 'Connect to ' + pad
}

export function inspectWiring(sensors, links) {
  const counts = new Map()
  const circuit = parts(sensors).map((s) => {
    const terminals = contacts(s).map((c) => {
      const id = links[s.kind]?.[c.label] || ''
      const pin = physical[id]
      if (pin) counts.set(pin, (counts.get(pin) || 0) + 1)
      return { ...c, id, expected: recommended(s, c.pad), pin }
    })
    return { s, terminals }
  })
  return circuit.map(({ s, terminals }) => {
    for (const t of terminals) t.error = check(s, t, t.pin, counts)
    const fault = terminals.find((t) => t.error && t.id) || terminals.find((t) => t.error)
    const signal = terminals.find((t) => t.label === 'S' || t.label === 'A')
    return {
      kind: s.kind,
      name: catalog[s.kind]?.name ?? 'Red LED',
      terminals,
      ready: !fault,
      issue: fault ? fault.label + ' · ' + fault.error : '',
      pin: fault ? (fault.id ? 'Check' : 'Open') : (signal?.pin ?? s.pin),
    }
  })
}

export function ledLevel(frame, pin) {
  if (!frame || !pin) return 0
  if (pin === 'PB0' && frame.duty != null) return frame.duty
  return frame.pins?.[pin] ? 100 : 0
}

// Supply a complete set of external voltages every tick. Removing a wire
// releases its pin, even if a button tap was latched on the previous tick.
export function signals(sensors, { manual, devices }, tap) {
  const active = sensors
    .filter((s, i) => devices[i].ready)
    .map((s) => (s.kind === 'button' && tap ? { ...s, value: true } : s))
  const values = inputs(active)
  if (manual) {
    const patches = {}
    for (const s of active) {
      const t = devices.find((d) => d.kind === s.kind)
      if (catalog[s.kind].pin === 'PA0') patches[t.pin] = adc(s)
      else if (['button', 'motion'].includes(s.kind)) patches[t.pin] = s.value ? 4095 : 0
    }
    values.patches = patches
    values.adc = patches.PA0 ?? 0
    values.adc3 = patches.PA3 ?? 0
  }
  return values
}
