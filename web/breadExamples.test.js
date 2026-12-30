import test from 'node:test'
import assert from 'node:assert/strict'
import { breadExamples } from './src/breadExamples.js'
import { components, readCircuit, simulate, socket } from './src/breadboard.js'

const circuits = Object.fromEntries(breadExamples.map((e) => [e.id, e.parts]))
const adjust = (parts, id, value) => parts.map((p) => (p.id === id ? { ...p, value } : p))

function run(parts, drivers, memory = {}) {
  const state = simulate(parts, { drivers }, memory, 0.1)
  assert.deepEqual(state.warnings, [])
  return state
}

function near(value, expected, tolerance) {
  assert.ok(Math.abs(value - expected) <= tolerance, value + ' should be near ' + expected)
}

test('every starter survives a circuit export and uses a separate socket for each lead', () => {
  assert.deepEqual(Object.keys(circuits), ['blink', 'button', 'pot', 'rc', 'light'])
  for (const { name, parts, steps, source } of breadExamples) {
    assert.ok(name.length <= 22)
    assert.equal(steps.length, 3)
    assert.match(source, /^#include "lab.h"/)
    const saved = JSON.stringify({ format: 'PinLab/1', parts })
    assert.deepEqual(readCircuit(saved), parts, name)
    const sockets = parts.flatMap((p) => p.pins)
    assert.equal(new Set(sockets).size, sockets.length, name)
    for (const p of parts) {
      if (p.kind === 'wire') continue
      const first = socket[p.pins[0]]
      const last = socket[p.pins.at(-1)]
      assert.equal(Math.hypot(first.x - last.x, first.y - last.y), components[p.kind].span * 20)
    }
  }
})

test('blinking LED goes dark at LOW and a larger series resistor reduces HIGH current', () => {
  const on = run(circuits.blink, { PB0: 'high' })
  near(on.readings.D1.current, 0.004, 0.001)
  near(on.readings.R1.current, on.readings.D1.current, 1e-8)
  const dim = run(adjust(circuits.blink, 'R1', 1000), { PB0: 'high' })
  assert.ok(dim.readings.D1.brightness > 0 && dim.readings.D1.brightness < on.readings.D1.brightness)
  assert.equal(run(circuits.blink, { PB0: 'low' }).readings.D1.brightness, 0)
})

test('switch connects PA1 to 3V3, pull-down restores LOW, rail bridge returns both lamp currents', () => {
  for (const pressed of [false, true]) {
    const parts = adjust(circuits.button, 'SW1', Number(pressed))
    const drivers = { PA1: 'input', PB1: pressed ? 'low' : 'high', PB0: pressed ? 'high' : 'low' }
    const { patches, readings } = run(parts, drivers)
    near(patches.PA1, pressed ? 4095 : 0, 1)
    assert.equal(readings.D1.brightness > 0, !pressed)
    assert.equal(readings.D2.brightness > 0, pressed)
    near(Math.abs(readings.W3.current), readings.D1.current + readings.D2.current, 1e-8)
  }
})

test('potentiometer wiper sweeps the full range in the documented direction', () => {
  for (const value of [0, 25, 50, 75, 100]) {
    const { voltages, patches } = run(adjust(circuits.pot, 'RV1', value), { PA0: 'analog' })
    near(voltages.PA0, (3.3 * value) / 100, 0.001)
    near(patches.PA0, (4095 * value) / 100, 1)
  }
})

test('RC measurement reaches one time constant, then discharges through the same resistor', () => {
  for (const resistance of [10000, 20000]) {
    const parts = adjust(circuits.rc, 'R1', resistance)
    let memory = {}
    let previous = 0
    const tau = resistance * 0.0001
    for (let i = 1; i <= 100; i++) {
      const charging = i <= 50
      const state = run(parts, { PB0: charging ? 'high' : 'low', PA0: 'analog' }, memory)
      memory = state.memory
      const volts = state.voltages.PA0
      assert.ok(charging ? volts > previous : volts < previous)
      const t = (charging ? i : i - 50) / 10
      const decay = Math.exp(-t / tau)
      const ideal = charging ? 3.3 * (1 - decay) : 3.3 * (1 - Math.exp(-5 / tau)) * decay
      near(volts, ideal, 0.08)
      near(state.patches.PA0, (volts * 4095) / 3.3, 1)
      previous = volts
    }
  }
})

test('the LDR divider reaches both thresholds and stays in the dead band at half light', () => {
  for (const [light, on, expected] of [
    [20, true, 822],
    [50, true, 2048],
    [80, false, 3273],
    [50, false, 2048],
  ]) {
    const parts = adjust(circuits.light, 'LDR1', light)
    const state = run(parts, { PB0: on ? 'high' : 'low', PA0: 'analog' })
    near(state.patches.PA0, expected, 1)
    assert.equal(state.readings.D1.brightness > 0, on)
  }
})
