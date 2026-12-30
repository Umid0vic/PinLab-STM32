import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_PARTS,
  endpointName,
  footprint,
  holes,
  ports,
  prepareCircuit,
  readCircuit,
  simulate,
  socket,
  sockets,
  validatePart,
} from './src/breadboard.js'

const load = (...parts) => readCircuit(JSON.stringify({ format: 'PinLab/1', parts }))
const wire = (a, b) => ({ kind: 'wire', pins: [a, b] })
const resistor = (a, b, value) => ({ kind: 'resistor', pins: [a, b], value })
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-7, actual + ' should be close to ' + expected)
}

test('420 distinct holes form 60 five-hole clips and four independent power rails', () => {
  assert.equal(holes.length, 420)
  assert.equal(ports.length, 40)
  assert.equal(Object.keys(socket).length, sockets.length)
  assert.equal(new Set(sockets.map((h) => h.x + ',' + h.y)).size, sockets.length)
  const nets = new Set()
  for (let col = 1; col <= 30; col++) {
    for (const bank of ['ABCDE', 'FGHIJ']) {
      const first = socket[bank[0] + col]
      for (const row of bank) {
        const h = socket[row + col]
        assert.equal(h.x, first.x)
        assert.equal(h.node, first.node)
      }
      nets.add(first.node)
    }
  }
  assert.ok(socket.F1.y - socket.E1.y > socket.E1.y - socket.D1.y)
  for (const rail of ['T+', 'T-', 'B+', 'B-']) {
    const first = socket[rail + '1']
    for (let col = 1; col <= 30; col++) {
      const h = socket[rail + col]
      assert.equal(h.y, first.y)
      assert.equal(h.node, first.node)
    }
    nets.add(first.node)
  }
  assert.equal(nets.size, 64)
})

test('duplicated power headers share voltage while unpowered breadboard rails float', () => {
  const net = simulate(load(wire('3V3B', 'T+2'), wire('GND2', 'B-25')))
  for (const id of ['3V3', '3V3B', 'T+1', 'T+30']) near(net.voltages[id], 3.3)
  for (const id of ['GND', 'GND2', 'GND3', 'B-1', 'B-30']) near(net.voltages[id], 0)
  assert.equal(endpointName('3V3B'), '3V3')
  assert.equal(endpointName('GND3'), 'GND')
  assert.equal(endpointName('T+2'), 'T+2')
  assert.equal(net.voltages['T-1'], undefined)
  assert.equal(net.voltages['B+2'], undefined)
  assert.deepEqual(net.patches, {})
})

test('automatic footprints rotate and reverse at the edge, with a centered wiper', () => {
  assert.deepEqual(footprint('resistor', 'C1'), ['C1', 'C5'])
  assert.deepEqual(footprint('resistor', 'C30'), ['C30', 'C26'])
  assert.deepEqual(footprint('led', 'A3', null, 1), ['A3', 'C3'])
  assert.deepEqual(footprint('pot', 'D10', null, 2), ['D10', 'D8', 'D6'])
  assert.deepEqual(footprint('pot', 'E3', null, 3), ['E3', 'C3', 'A3'])
  assert.deepEqual(footprint('wire', 'PB0', 'F3'), ['PB0', 'F3'])
  assert.deepEqual(footprint('resistor', 'PB0', 'F3'), [])
  assert.deepEqual(footprint('led', 'A1', 'B2'), [])
  assert.deepEqual(footprint('pot', 'B2', 'B5'), [])
})

test('jumpers may reuse a header or clip but never an occupied hole or duplicate link', () => {
  const parts = load(wire('PA0', 'A1'))
  assert.equal(validatePart(parts, wire('PA0', 'F1')), '')
  assert.equal(validatePart(parts, wire('PB1', 'E1')), '')
  assert.match(validatePart(parts, wire('A1', 'PA0')), /already/i)
  assert.match(validatePart(parts, wire('PB1', 'A1')), /occupied/i)
  assert.throws(() => load(wire('A1', 'A1')))
  assert.throws(() => load(wire('PA0', 'A1'), resistor('A1', 'A5', 1000)))
  assert.throws(() => load(resistor('PA1', 'A5', 220)))
  assert.throws(() => load(resistor('A1', 'B2', 220)))
  assert.throws(() => load({ kind: 'pot', value: 50, pins: ['B2', 'B3', 'B6'] }))
})

test('round trip preserves stable part IDs and values, and releases a held button', () => {
  const saved = [
    { ...wire('PB1', 'B1'), id: 'W10', color: 'purple' },
    { ...resistor('D1', 'D5', 470), id: 'R3' },
    { kind: 'led', pins: ['E5', 'E7'], id: 'D7', color: 'white' },
    { kind: 'switch', pins: ['F1', 'F4'], id: 'SW4', value: 1 },
    { kind: 'button', pins: ['G4', 'G6'], id: 'SW2', value: 1 },
  ]
  const loaded = load(...saved)
  assert.deepEqual(loaded, [...saved.slice(0, -1), { ...saved.at(-1), value: 0 }])
  assert.deepEqual(load(...loaded), loaded)
  const sanitized = load(
    { ...wire('A2', 'F2'), id: 'W8', transient: 42 },
    { ...wire('A3', 'F3'), id: 'W8' },
    { ...wire('A4', 'F4'), id: '__proto__' },
  )
  assert.equal(new Set(sanitized.map((p) => p.id)).size, 3)
  assert.equal(sanitized[0].id, 'W8')
  for (const p of sanitized) {
    assert.match(p.id, /^W[1-9]\d*$/)
    assert.equal(p.color, 'blue')
    assert.ok(!Object.hasOwn(p, 'transient'))
  }
})

test('invalid file formats, unknown sockets, malformed fields and excess parts are rejected', () => {
  assert.throws(() => readCircuit('{'))
  assert.throws(() => readCircuit('{"format":"PinLab/2","parts":[]}'))
  assert.throws(() => readCircuit('{"format":"PinLab/1","parts":{}}'))
  for (const p of [
    null,
    wire('A31', 'A1'),
    wire('constructor', 'A1'),
    wire(['A1'], 'B1'),
    { kind: 'wire', pins: ['A1'] },
    { ...wire('B1', 'B4'), kind: '__proto__' },
    { ...wire('B1', 'B4'), kind: ['wire'] },
    { ...wire('B1', 'B4'), color: ['red'] },
    { ...wire('B1', 'B4'), color: 'invalid' },
    { kind: 'led', pins: ['B1', 'B3'], color: 'purple' },
  ])
    assert.throws(() => load(p), Error, JSON.stringify(p))
  const full = holes.slice(0, MAX_PARTS).map((h) => wire('GND', h.id))
  assert.equal(load(...full).length, MAX_PARTS)
  assert.throws(() => load(...full, wire('GND', holes[MAX_PARTS].id)))
})

test('numeric import bounds are enforced, including binary contact states', () => {
  for (const [kind, low, high] of [
    ['resistor', 0.1, 10000000],
    ['capacitor', 0.0001, 100000],
    ['ldr', 0, 100],
    ['pot', 0, 100],
    ['switch', 0, 1],
    ['button', 0, 1],
  ]) {
    const pins = kind === 'pot' ? ['C1', 'C3', 'C5'] : ['C1', 'C5']
    const check = (value) => load({ kind, value, pins })
    for (const value of [low, high]) assert.equal(check(value).length, 1)
    for (const value of [null, undefined, true, '1', low - 1, high + 1])
      assert.throws(() => check(value), Error, kind + ' value ' + value)
    if (kind === 'switch' || kind === 'button') assert.throws(() => check(0.5))
  }
})

test('high-impedance ADC and GPIO inputs cannot drive one another from old pin samples', () => {
  const inputs = [wire('PA6', 'A4'), wire('PB1', 'C4'), wire('PC15', 'F4')]
  const frame = {
    drivers: { PA6: 'analog', PB1: 'input', PC15: 'input', PB4: 'high' },
    pins: { PA6: 1, PB1: 1, PC15: 1 },
  }
  const loose = simulate(load(...inputs), frame)
  assert.deepEqual(loose.patches, {})
  assert.equal(loose.voltages.A4, undefined)
  assert.ok(loose.floating.includes('PA6'))
  near(loose.voltages.PB4, 3.3)
  const driven = simulate(load(...inputs, wire('3V3', 'E4'), wire('GND', 'J4')), frame)
  assert.deepEqual(driven.patches, { PA6: 4095, PB1: 4095, PC15: 0 })
  assert.equal(driven.connected.PA6, driven.connected.PB1)
  assert.notEqual(driven.connected.PA6, driven.connected.PC15)
  assert.deepEqual(simulate(load(...inputs), frame).patches, {})
})

test('an internal 40 kΩ pull and an external 10 kΩ resistor load the same ADC pin', () => {
  for (const [mode, rail, code] of [
    ['pullup', 'GND', 819],
    ['pulldown', '3V3', 3276],
  ]) {
    const net = simulate(load(wire('PA2', 'A2'), resistor('D2', 'D6', 10000), wire(rail, 'A6')), {
      drivers: { PA2: mode },
    })
    assert.equal(net.patches.PA2, code)
    assert.deepEqual(net.warnings, [])
  }
})

test('GPIO shorts and 5 V inputs produce warnings and bounded 12-bit samples', () => {
  const opposed = simulate(load(wire('PB0', 'A9'), wire('PB1', 'E9')), {
    drivers: { PB0: 'high', PB1: 'low' },
  })
  near(opposed.voltages.PB0, 1.65)
  near(opposed.currents.PB0, 3.3 / 60)
  near(opposed.currents.PB1, -3.3 / 60)
  assert.match(opposed.warnings.join(' '), /short.*PB0.*PB1/i)
  const high = simulate(load(wire('5V', 'A1'), wire('PA3', 'E1')), { drivers: { PA3: 'analog' } })
  near(high.voltages.PA3, 5)
  assert.deepEqual(high.patches, { PA3: 4095 })
  assert.match(high.warnings.join(' '), /PA3.*3\.3 V/i)
})

test('PWM drives an analog loopback with duty-averaged voltage and output resistance', () => {
  const loop = [wire('PB0', 'A7'), wire('PA0', 'C7')]
  const drivers = { PB0: 'pwm', PA0: 'analog' }
  for (const duty of [0, 25, 40, 75, 100]) {
    const frame = { drivers, duty, pins: { PB0: duty < 50 ? 1 : 0 } }
    const parts = load(...loop)
    const source = prepareCircuit(parts, frame).drivers.find((d) => d.name === 'PB0')
    assert.equal(source.resistance, 30)
    near(source.voltage, (3.3 * duty) / 100)
    assert.equal(simulate(parts, frame).patches.PA0, Math.round((4095 * duty) / 100))
    const loaded = simulate(load(...loop, resistor('E7', 'E11', 1000), wire('GND3', 'A11')), frame)
    near(loaded.voltages.PA0, (source.voltage * 1000.1) / 1030.1)
    near(loaded.currents.PB0, source.voltage / 1030.1)
    assert.deepEqual(loaded.warnings, [])
  }
})
