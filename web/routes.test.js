import test from 'node:test'
import assert from 'node:assert/strict'
import { routeWire } from './src/routes.js'

const board = { x: 77, y: 39, width: 180, height: 456 }
const wide = { x: 6, y: 72, width: 456, height: 180 }
const dir = { right: [1, 0], left: [-1, 0], top: [0, -1], bottom: [0, 1] }

// Read the actual SVG commands, checking the line tangents at each connector.
function check(start, end, body, lane, obstacles = []) {
  const d = routeWire(start, end, body, lane, obstacles)
  const commands = d.match(/[MLQ][^MLQ]+/g)
  assert.equal(commands.join(''), d)
  const points = commands.map((command) => {
    const coords = command.slice(1).trim().split(/\s+/).map(Number)
    assert.equal(coords.length, command[0] === 'Q' ? 4 : 2)
    assert.ok(coords.every(Number.isFinite))
    return coords
  })
  assert.deepEqual(points[0], [start.x, start.y])
  assert.deepEqual(points.at(-1), [end.x, end.y])
  const direction = (pin, [x, y]) => [Math.sign(x - pin.x), Math.sign(y - pin.y)]
  assert.deepEqual(direction(start, points[1]), dir[start.side], d)
  assert.deepEqual(direction(end, points.at(-2).slice(-2)), dir[end.side], d)
  return points
}

// Sample the quadratic corners as well as the straight sections. Once a wire
// has exited a box it must not enter again, even halfway through a segment.
function avoids(points, rect) {
  let [x, y] = points[0]
  let exited = false
  for (const p of points.slice(1)) {
    const [u, v] = p.slice(-2)
    const n = Math.ceil(Math.hypot(u - x, v - y))
    for (let i = 0; i <= n; i++) {
      const t = n ? i / n : 1
      const mix = (a, b, c) =>
        p.length === 2 ? a + (c - a) * t : a * (1 - t) ** 2 + 2 * b * t * (1 - t) + c * t * t
      const px = mix(x, p[0], u),
        py = mix(y, p[1], v)
      const inside = px > rect.x && px < rect.x + rect.width && py > rect.y && py < rect.y + rect.height
      if (!inside) exited = true
      else if (exited) assert.fail('Wire crosses the body at ' + px + ', ' + py)
    }
    x = u
    y = v
  }
  assert.ok(exited)
}

test('six adjacent SPI jumpers get separate rounded turns in either board orientation', () => {
  for (const body of [board, wide]) {
    const target = { x: body === board ? 366 : 579, y: 83, width: 179, height: 88 }
    const rails = new Set()
    for (let i = 0; i < 6; i++) {
      const start =
        body === board
          ? { x: 244, y: 230 + 22 * i, side: 'right' }
          : { x: 197 + 22 * i, y: 85, side: 'top' }
      const p = check(start, { x: target.x + 9, y: 97 + i * 12, side: 'left' }, body, i, [target])
      avoids(p, body)
      const turns = p.filter((v) => v.length === 4)
      assert.ok(turns.length >= 2)
      rails.add(turns.at(-1)[0])
    }
    assert.equal(rails.size, 6)
  }
})

test('opposite header cables clear the board and its debug connector', () => {
  const tracks = new Set()
  for (const [lane, y] of [428, 362, 340].entries()) {
    const p = check(
      { x: 90, y, side: 'left' },
      { x: 375, y: 118 + 18 * lane, side: 'left' },
      board,
      lane,
    )
    avoids(p, board)
    avoids(p, { x: 123, y: 493, width: 88, height: 16 })
    tracks.add(Math.max(...p.map((c) => c[1])))
  }
  assert.equal(tracks.size, 3)
  const p = check({ x: 329, y: 239, side: 'bottom' }, { x: 570, y: 126, side: 'left' }, wide, 2)
  avoids(p, wide)
})

test('a module placed across a direct lead causes a detour around its body', () => {
  const block = { x: 310, y: 155, width: 130, height: 150 }
  const dest = { x: 541, y: 180, width: 174, height: 88 }
  const p = check({ x: 244, y: 225, side: 'right' }, { x: 550, y: 227, side: 'left' }, board, 0, [
    block,
    dest,
  ])
  avoids(p, board)
  avoids(p, block)
})

test('each LED contact is reached from below while avoiding the sensor above it', () => {
  const led = { x: 418, y: 280, width: 84, height: 166 }
  const sensor = { x: 366, y: 85, width: 179, height: 88 }
  for (const [i, y] of [208, 54].entries()) {
    const p = check(
      { x: 244, y, side: 'right' },
      { x: 449 + 23 * i, y: 418 + 24 * i, side: 'bottom' },
      board,
      i + 3,
      [sensor, led],
    )
    avoids(p, board)
    avoids(p, sensor)
  }
})

test('fractional positions and temporary drag overlaps always have valid tangents', () => {
  const start = Object.freeze({ x: 244, y: 208, side: 'right' })
  const boxes = Object.freeze([Object.freeze({ x: 207, y: 87, width: 170, height: 84 })])
  for (let lane = 0; lane <= 28; lane++) {
    const end = Object.freeze({ x: 172.5 + lane * 6.125, y: 105.75 + lane * 0.72, side: 'left' })
    check(start, end, board, lane, boxes)
    assert.equal(routeWire(start, end, board, lane, boxes), routeWire(start, end, board, lane, boxes))
  }
})

test('a packed stack shares supply tracks without merging separate input signals', () => {
  const sensors = [42, 112, 181, 250, 319, 388].map((y) => ({
    x: 412.06,
    y: y - 21.42,
    width: 91.29,
    height: 44.88,
  }))
  const boxes = [...sensors, { x: 444.04, y: 473.76, width: 31.92, height: 63.08 }]
  const slots = new Set()
  for (let i = 0; i < 8; i++) {
    const start = { x: 244, y: 230 + i * 22, side: 'right', name: 'PA' + (7 - i) }
    const end = { x: 416.65, y: sensors[i % 6].y + 22, side: 'left' }
    const p = check(start, end, board, i, boxes)
    slots.add(p[2][0])
  }
  assert.equal(slots.size, 8)
  const gnd = { x: 244, y: 76, side: 'right', name: 'GND' }
  const tracks = sensors.map(
    (r, i) => check(gnd, { x: 416.65, y: r.y + 22, side: 'left' }, board, 3 * i, boxes)[2][0],
  )
  assert.equal(new Set(tracks).size, 1)
  assert.ok(!slots.has(tracks[0]))
  for (const [i, y] of [208, 54].entries()) {
    const end = { kind: 'led', scale: 0.38, x: 455.82 + i * 8.74, y: 526.2 + i * 9.12, side: 'bottom' }
    const p = check({ x: 244, y, side: 'right' }, end, board, 22 + i, boxes)
    avoids(p, board)
    assert.ok(Math.max(...p.map((v) => v[1])) < 545)
  }
})
