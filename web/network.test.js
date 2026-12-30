import test from 'node:test'
import assert from 'node:assert/strict'
import { solve } from './src/network.js'

const part = (id, kind, a, b, value, color) => ({ id, kind, nodes: [a, b], value, color })
const source = (node, voltage, resistance = 0.1) => ({ node, name: node, voltage, resistance })
const rails = [source('V', 3.3), source('G', 0)]
function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + ' should be close to ' + expected)
}

test('loaded divider obeys Ohm’s law, including source impedance and current signs', () => {
  const net = solve(
    [
      part('R1', 'resistor', 'V', 'M', 1000),
      part('R2', 'resistor', 'M', 'G', 1000),
      part('R3', 'resistor', 'G', 'M', 1000),
    ],
    rails,
  )
  const amps = 3.3 / 1500.2
  close(net.volts.M, amps * 500.1)
  close(net.readings.R1.voltage, amps * 1000)
  close(net.readings.R2.current, amps / 2)
  close(net.readings.R3.current, -amps / 2)
  close(net.currents.V, amps)
  close(net.currents.G, -amps)
  assert.deepEqual(net.floating, [])
  assert.deepEqual(net.warnings, [])
  assert.notEqual(net.connected.M, net.connected.V)
})

test('jumpers and closed contacts share a net and carry the signed branch currents', () => {
  const links = [
    part('W1', 'wire', 'V', 'A'),
    part('S1', 'switch', 'B', 'A', 1),
    part('B1', 'button', 'A', 'C', 1),
    part('R1', 'resistor', 'B', 'G', 2200),
    part('R2', 'resistor', 'C', 'G', 1000),
  ]
  const net = solve(links, rails)
  for (const name of ['A', 'B', 'C']) {
    assert.equal(net.connected[name], net.connected.V)
    assert.equal(net.volts[name], net.volts.V)
  }
  close(net.readings.W1.current, net.currents.V)
  close(net.readings.S1.current, -net.readings.R1.current)
  close(net.readings.B1.current, net.readings.R2.current)
  const opened = solve(
    links.map((p) => ({ ...p, value: p.kind === 'button' ? 0 : p.value })),
    rails,
  )
  close(opened.readings.B1.current, 0)
  assert.ok(opened.readings.B1.voltage > 3.29)
  assert.notEqual(opened.connected.A, opened.connected.C)
})

test('an open switch floats until a pull is present and a closed switch overrides it', () => {
  const sw = part('SW', 'switch', 'PA1', 'G', 0)
  assert.deepEqual(solve([sw], rails).floating, ['PA1'])
  const drivers = [...rails, source('PA1', 3.3, 40000)]
  close(solve([sw], drivers).volts.PA1, 3.3)
  const closed = solve([{ ...sw, value: 1 }], drivers)
  assert.ok(closed.volts.PA1 < 0.00001)
  assert.deepEqual(closed.warnings, [])
})

test('potentiometer reports wiper relative to B and responds to a load', () => {
  const pot = { kind: 'pot', id: 'RV1', nodes: ['V', 'M', 'G'], value: 50 }
  for (const value of [0, 25, 50, 75, 100]) {
    const net = solve([{ ...pot, value }], rails)
    close(net.volts.M, (3.3 * value) / 100, 0.00004)
    close(net.readings.RV1.voltage, net.volts.M - net.volts.G)
    close(net.readings.RV1.current, 3.3 / 10000.2)
  }
  close(solve([pot, part('R', 'resistor', 'M', 'G', 5000)], rails).volts.M, 1.1, 0.0001)
})

test('the 10 kΩ photoresistor divider rises through half scale at 50% light', () => {
  for (const [light, resistance] of [
    [0, 100000],
    [50, 10000],
    [100, 1000],
  ]) {
    const net = solve(
      [part('LDR', 'ldr', 'V', 'M', light), part('R', 'resistor', 'M', 'G', 10000)],
      rails,
    )
    close(net.volts.M, (3.3 * 10000.1) / (resistance + 10000.2))
  }
})

test('LEDs have color-dependent forward drops, sensible brightness and no light in reverse', () => {
  const circuit = (color, ohms = 330) =>
    solve([part('R', 'resistor', 'V', 'M', ohms), part('D', 'led', 'M', 'G', undefined, color)], rails)
  let previous = 0
  for (const color of ['red', 'yellow', 'green', 'blue', 'white']) {
    const { readings, warnings } = circuit(color)
    assert.ok(readings.D.voltage > previous && readings.D.voltage < 3.3)
    assert.ok(readings.D.brightness > 0 && readings.D.brightness <= 100)
    close(readings.D.current, readings.R.current)
    assert.deepEqual(warnings, [])
    previous = readings.D.voltage
  }
  const red = circuit('red').readings.D
  assert.ok(red.current > 0.004 && red.current < 0.005)
  assert.ok(circuit('red', 1000).readings.D.brightness < red.brightness)
  const reversed = solve([part('D', 'led', 'G', 'V')], rails)
  close(reversed.readings.D.current, 0)
  assert.equal(reversed.readings.D.brightness, 0)
  assert.match(reversed.warnings.join(' '), /D.*reversed/i)
})

test('reverse-biased silicon diode blocks and a series pair conducts below the rail', () => {
  const { readings } = solve(
    [
      part('R', 'resistor', 'V', 'M', 1000),
      part('D1', 'diode', 'M', 'X'),
      part('D2', 'diode', 'X', 'G'),
      part('D3', 'diode', 'G', 'M'),
    ],
    rails,
  )
  assert.ok(readings.D1.voltage > 0.6 && readings.D1.voltage < 0.75)
  close(readings.D1.current, readings.R.current)
  close(readings.D2.current, readings.R.current)
  close(readings.D3.current, 0)
})

test('direct shorts and overloaded outputs are reported without warning on weak pulls', () => {
  const short = solve([part('W', 'wire', 'V', 'G')], rails)
  close(short.volts.V, 1.65)
  close(short.currents.V, 16.5)
  assert.match(short.warnings.join(' '), /short.*V.*G/i)
  const net = solve([part('D1', 'led', 'PB0', 'G')], [...rails, source('PB0', 3.3, 30)])
  assert.match(net.warnings.join(' '), /PB0.*overcurrent/i)
  assert.match(net.warnings.join(' '), /D1.*resistor/i)
  assert.equal(net.readings.D1.brightness, 100)
})

const rc = [part('R', 'resistor', 'V', 'M', 10000), part('C', 'capacitor', 'M', 'G', 100)]
test('a reversed electrolytic gives a polarity warning as it charges', () => {
  const reversed = [rc[0], part('C', 'capacitor', 'G', 'M', 100)]
  assert.match(solve(reversed, rails, {}, 1).warnings.join(' '), /C has reverse voltage/)
  assert.deepEqual(solve(rc, rails, {}, 1).warnings, [])
})

test('10 kΩ and 100 µF charge and discharge over one second with reusable state', () => {
  const memory = Object.freeze({ C: 0 })
  let frame = solve(rc, rails, memory)
  assert.ok(frame.readings.C.current > 0)
  for (let i = 1; i < 20; i++) frame = solve(rc, rails, frame.memory)
  close(frame.memory.C, 3.3 * (1 - Math.exp(-1)), 0.002)
  close(frame.readings.C.current, frame.readings.R.current)
  const paused = solve(rc, rails, frame.memory, 0)
  assert.deepEqual(paused.memory, frame.memory)
  close(paused.readings.C.voltage, frame.memory.C, 1e-6)
  const discharge = [source('V', 0), source('G', 0)]
  const initial = frame.memory.C
  for (let i = 0; i < 20; i++) frame = solve(rc, discharge, frame.memory)
  assert.ok(frame.readings.C.current < 0)
  close(frame.memory.C, initial * Math.exp(-1), 0.002)
})

test('a diode clamp changes state during a charge step and preserves KCL', () => {
  const net = solve([...rc, part('D', 'diode', 'M', 'G')], rails, {}, 0.5)
  assert.ok(net.memory.C > 0.62 && net.memory.C < 0.64)
  close(net.readings.R.current, net.readings.C.current + net.readings.D.current)
  assert.deepEqual(net.warnings, [])
})

test('a floating capacitor and redundant jumper loop retain finite relative voltages', () => {
  const net = solve(
    [
      part('C', 'capacitor', 'A', 'B', 100),
      part('W1', 'wire', 'B', 'C'),
      part('W2', 'wire', 'C', 'D'),
      part('W3', 'wire', 'D', 'B'),
      part('R', 'resistor', 'X', 'Y', 1e7),
      part('D', 'led', 'G', 'K'),
    ],
    rails,
    { C: 2.5 },
  )
  close(net.volts.A - net.volts.D, 2.5)
  assert.deepEqual(net.floating, ['A', 'B', 'C', 'D', 'K', 'X', 'Y'])
  assert.deepEqual(net.warnings, [])
  assert.ok(Object.values(net.volts).every(Number.isFinite))
  for (const reading of Object.values(net.readings))
    assert.ok(Object.values(reading).every(Number.isFinite))
})

test('arbitrary node labels and ids do not collide with object keys', () => {
  const net = solve([part('__proto__', 'wire', 'constructor', 'V')], rails)
  close(net.volts.constructor, 3.3)
  close(net.readings.__proto__.voltage, 0)
  assert.ok(Object.hasOwn(net.readings, '__proto__'))
})

test('invalid pin counts and oversized circuits stop before matrix allocation', () => {
  assert.deepEqual(solve([], []).warnings, [])
  const missing = solve([part('RV', 'pot', 'V', 'M', 50)], rails)
  assert.match(missing.warnings[0], /RV/)
  const repeated = Array(1000).fill(part('R', 'resistor', 'V', 'G', 1000))
  assert.match(solve(repeated, rails).warnings[0], /too many/i)
})

test('a 100-part ladder gives the correct midpoint without mutating its parts', () => {
  const ladder = Array.from({ length: 100 }, (_, i) =>
    Object.freeze(part('R' + i, 'resistor', 'n' + i, 'n' + (i + 1), 100)),
  )
  const net = solve(Object.freeze(ladder), [source('n0', 3.3), source('n100', 0)])
  close(net.volts.n50, 1.65)
  close(net.readings.R99.current, 3.3 / 10000.2)
  assert.deepEqual(net.warnings, [])
})
