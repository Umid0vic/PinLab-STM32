import test from 'node:test'
import assert from 'node:assert/strict'
import { attach, inputs, freePin } from './src/hardware.js'
import { defaultLinks, inspectWiring, ledLevel, signals, pins } from './src/wiring.js'
import { geometry, nearest, rectangle, terminalPoints } from './src/layout.js'

function connected(sensors, links, tap = false) {
  return signals(sensors, { manual: true, devices: inspectWiring(sensors, links) }, tap)
}

test('every stock device uses identical signals with untouched wiring', () => {
  const sensors = []
  for (const kind of ['light', 'temp', 'button', 'motion', 'tmp102', 'mcp3008'])
    sensors.push(attach(kind, freePin(sensors, kind)))
  const links = defaultLinks(sensors)
  const devices = inspectWiring(sensors, links)
  assert.ok(devices.every((d) => d.ready))
  assert.deepEqual(signals(sensors, { manual: false, devices }), inputs(sensors))
  const { patches, ...rest } = connected(sensors, links)
  assert.deepEqual(rest, inputs(sensors))
  assert.deepEqual(patches, { PA0: 1310, PA3: 918, PA1: 0, PA2: 0 })
  assert.equal(links.led.K, 'GND')
  assert.equal(links.light['–'], 'GND2')
  assert.equal(new Set(pins.map((p) => p.id)).size, 40)
})
test('disconnecting a single lead removes the affected sensor, restoring it works on either rail', () => {
  const parts = [attach('tmp102'), attach('mcp3008')]
  const links = defaultLinks(parts)
  for (const { kind } of parts) {
    for (const label of Object.keys(links[kind])) {
      const wire = links[kind][label]
      links[kind][label] = ''
      assert.equal(connected(parts, links)[kind], undefined)
      links[kind][label] = wire
    }
    links[kind]['3V3'] = '3V3B'
    links[kind].GND = 'GND3'
    assert.equal(connected(parts, links)[kind], parts.find((s) => s.kind === kind).value)
  }
  links.tmp102.SDA = 'PB6'
  assert.equal(connected(parts, links).tmp102, undefined)
  assert.equal(connected(parts, links).mcp3008, 512)
})
test('a relocated sensor drives only the new ADC or GPIO pin, never a conflicting line', () => {
  const parts = [attach('temp'), attach('button'), attach('motion')]
  const links = defaultLinks(parts)
  links.temp.S = 'PB1'
  links.button.S = 'PA12'
  links.motion.S = 'PB10'
  let values = connected(parts, links, true)
  assert.equal(values.adc, 0)
  assert.deepEqual(values.patches, { PB1: 918, PA12: 4095, PB10: 0 })
  links.motion.S = 'PA12'
  values = connected(parts, links, true)
  assert.deepEqual(values.patches, { PB1: 918 })
  assert.equal(values.button, false)
  links.temp.S = 'PB11'
  assert.match(inspectWiring(parts, links)[0].issue, /ADC/)
  assert.deepEqual(connected(parts, links).patches, {})
})
test('ultrasonic power, trigger, echo and ground must all match', () => {
  const parts = [attach('distance')]
  const links = defaultLinks(parts)
  assert.equal(connected(parts, links).distance, 80)
  for (const [label, pin] of [
    ['+', '3V3'],
    ['TR', 'PB7'],
    ['EC', 'PB6'],
    ['–', ''],
  ]) {
    const broken = { ...links, distance: { ...links.distance, [label]: pin } }
    assert.equal(connected(parts, broken).distance, 0)
  }
})
test('external LED follows its chosen GPIO, PWM or disconnection', () => {
  const frame = { pins: { PB0: 0, PB1: 1, PB10: 0 }, duty: 47 }
  const level = (A, K) => {
    const [led] = inspectWiring([], { led: { A, K } })
    return ledLevel(frame, led.ready ? led.pin : null)
  }
  assert.equal(level('PB0', 'GND'), 47)
  assert.equal(level('PB1', 'GND2'), 100)
  assert.equal(level('PB10', 'GND'), 0)
  assert.equal(level('PB1', ''), 0)
  assert.equal(level('PB1', '3V3'), 0)
})
test('socket geometry follows the actual headers after rotation and moves', () => {
  const sensors = [attach('tmp102')]
  for (const wide of [true, false]) {
    const p = { x: wide ? 670 : 421, y: 179, wide }
    const layout = geometry(sensors, 700, 400, wide, { tmp102: p })
    const t = terminalPoints(layout.items, inspectWiring(sensors, defaultLinks(sensors)))
    const side = layout.boardPins.find((s) => s.id === 'PB7')
    assert.deepEqual([side.x, side.y], wide ? [329, 239] : [90, 362])
    const sda = t.find((t) => t.label === 'SDA')
    assert.equal(sda.x, p.x - 85)
    assert.equal(sda.y, p.y + 9)
    const [sensor, led] = layout.items
    const box = rectangle(led)
    const n = nearest(sensor, led, [layout.board, box], layout.bounds)
    assert.ok(n.x !== led.x || n.y !== led.y)
  }
})

test('crowded layouts reserve space for all component labels after a drop', () => {
  const parts = []
  for (const kind of ['tmp102', 'light', 'button', 'mcp3008', 'temp', 'motion'])
    parts.push(attach(kind, freePin(parts, kind)))
  const placed = { tmp102: { wide: false, x: 512, y: 91 }, light: { wide: false, x: 367, y: 52 } }
  const { board, items } = geometry(parts, 765, 410, false, placed)
  const boxes = [board, ...items.map(rectangle)]
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      assert.ok(
        a.x + a.width <= b.x || a.y + a.height <= b.y || b.x + b.width <= a.x || b.y + b.height <= a.y,
      )
    }
  }
})
