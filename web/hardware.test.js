import test from 'node:test'
import assert from 'node:assert/strict'
import { attach, freePin, inputs, formatTime } from './src/hardware.js'

test('two independent ADC channels and no duplicate sensors', () => {
  const sensors = [attach('light')]
  assert.equal(freePin(sensors, 'light'), null)
  const pin = freePin(sensors, 'temp')
  assert.equal(pin, 'PA3')
  sensors.push(attach('temp', pin))
  assert.equal(freePin(sensors, 'pot'), null)
  assert.equal(inputs(sensors).adc, 1310)
  assert.equal(inputs(sensors).adc3, 918)
  sensors.shift()
  assert.equal(freePin(sensors, 'pot'), 'PA0')
  assert.equal(inputs(sensors).adc, 0)
})

test('the 12-bit ADC preserves all slider values using the lesson math', () => {
  for (let value = 0; value <= 100; value++) {
    for (const kind of ['light', 'pot']) {
      const { adc } = inputs([{ ...attach(kind), value }])
      assert.equal(Math.floor((adc * 100 + 2047) / 4095), value)
    }
  }
  for (let value = -40; value <= 125; value++) {
    const { adc } = inputs([{ ...attach('temp'), value }])
    const millivolts = Math.floor((adc * 3300 + 2047) / 4095)
    assert.equal((millivolts - 500) / 10, value)
  }
})

test('digital signals and range can change together', () => {
  const sensors = [attach('motion'), attach('button'), attach('distance')]
  sensors[0].value = true
  for (let cm = 2; cm <= 400; cm++) {
    sensors[2].value = cm
    assert.deepEqual(inputs(sensors), { adc: 0, adc3: 0, button: false, motion: true, distance: cm })
  }
  assert.equal(inputs([]).distance, 0)
})

test('timestamps roll over at minute boundaries', () => {
  assert.equal(formatTime(60000, true), '01:00.000')
  assert.equal(formatTime(299999, true), '04:59.999')
})

test('I²C and SPI coexist with both ADC channels and the two digital inputs', () => {
  const sensors = []
  for (const kind of ['light', 'temp', 'button', 'motion', 'tmp102', 'mcp3008']) {
    const pin = freePin(sensors, kind)
    assert.ok(pin)
    sensors.push(attach(kind, pin))
    assert.equal(freePin(sensors, kind), null)
  }
  sensors[4].value = -0.0625
  sensors[5].value = 0
  assert.deepEqual(inputs(sensors), {
    adc: 1310,
    adc3: 918,
    button: false,
    motion: false,
    distance: 0,
    tmp102: -0.0625,
    mcp3008: 0,
  })
  assert.equal(freePin(sensors, 'distance'), null)
  sensors.splice(4, 2)
  assert.equal(inputs(sensors).tmp102, undefined)
  assert.equal(inputs(sensors).mcp3008, undefined)
  assert.equal(freePin(sensors, 'distance'), 'PB6 / PB7')
  assert.equal(freePin([attach('distance')], 'tmp102'), null)
})
