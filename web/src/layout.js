import { topPins, pins } from './wiring.js'
import { catalog } from './hardware.js'

export function geometry(sensors, width, height, wide, positions, moving) {
  // Group extra inputs into a vertical stack. Pin locations come from the physical header order.
  const layout = [
    { rows: [], scale: 1, ly: 240, lScale: 1 },
    { rows: [127], scale: 1, ly: 328, lScale: 1 },
    { rows: [122, 241], scale: 0.86, ly: 399, lScale: 0.86 },
    { rows: [46, 175, 300], scale: 0.78, ly: 438, lScale: 0.65 },
    { rows: [46, 144, 242, 340], scale: 0.66, ly: 465, lScale: 0.55 },
    { rows: [42, 123, 204, 285, 366], scale: 0.59, ly: 480, lScale: 0.46 },
    { rows: [42, 112, 181, 250, 319, 388], scale: 0.51, ly: 492, lScale: 0.38 },
  ]
  const { rows, scale, ly, lScale } = wide
    ? {
        rows: sensors.length === 2 ? [83, 210] : [131],
        scale: sensors.length === 2 ? 0.86 : 1,
        ly: 149,
        lScale: 1,
      }
    : layout[sensors.length]
  const cx = wide ? 664 : 460
  const lx = wide ? (sensors.length ? 866 : 640) : 460
  // Follow the order of the GPIO header. Keep i for the original control.
  const order = (s) => (s.kind === 'mcp3008' ? 0 : s.pin.startsWith('PB') ? 500 : topPins.indexOf(s.pin))
  const stack = sensors
    .map((s, i) => ({ ...s, i }))
    .sort((a, b) => order(a) - order(b))
    .map((s, i) => ({
      ...s,
      x: cx - 77 * scale,
      y: !wide && sensors.length === 1 && ['tmp102', 'mcp3008'].includes(s.kind) ? 144 : rows[i],
    }))
  const board = wide
    ? { x: 6, y: 72, width: 456, height: 180 }
    : { x: 77, y: 39, width: 180, height: 456 }
  const boardPins = pins.map(({ i, side, ...pin }) => {
    const alt = side === 'left'
    return wide
      ? { ...pin, x: 21 + 22 * i, y: alt ? 239 : 85, side: alt ? 'bottom' : 'top' }
      : { ...pin, x: alt ? 90 : 244, y: 54 + 22 * i, side }
  })
  const count = sensors.length
  const sides = sensors.some((s) => s.pin.startsWith('PB'))
  const extra = Math.max(0, (400 - height) / 4)
  const bounds = wide
    ? [-32, -38 - extra / 2, count ? 1000 : 774, 350 + extra]
    : sides
      ? [-6, -extra / 5, 588, 560 + extra]
      : [46, -extra / 5, count ? 536 : 500, 550 + extra]
  const fitScale = Math.min(width / bounds[2], height / bounds[3])
  const labelScale = Math.min(
    count === 6 ? 0.96 : count === 5 ? 1 : count > 2 ? 1.08 : 1.18,
    Math.max(1, 0.86 / fitScale),
  )
  const sensorItems = stack.map((s) => ({
    kind: s.kind,
    index: s.i,
    x: s.x + 77 * scale,
    y: s.y,
    scale,
    label: 42 * scale + (count >= 5 ? 14 : count >= 3 ? 17 : 24),
    box: {
      x: -94 * scale,
      y: -42 * scale,
      width: 179 * scale,
      height: 88 * scale + (count > 3 ? 15 : 31),
    },
  }))
  const led = {
    kind: 'led',
    x: lx,
    y: ly,
    scale: lScale,
    label: -(59 * lScale + 17 * labelScale),
    box: { x: -42 * lScale, y: -59 * lScale - 25, width: 84 * lScale, height: 177 * lScale + 25 },
  }
  const items = [...sensorItems, led]
  // Keep the stock layout until the user positions a part. Positions use SVG
  // units so zoom, panning and the editor divider never change a circuit.
  // Reserve the label footprint for collisions, but keep the smaller
  // component outline for the cable router so the plug remains exposed.
  for (const p of items) {
    const sensor = sensors[p.index]
    const chars = (sensor ? catalog[p.kind].name : 'Red LED').length
    const code = Math.max(5, sensor?.pin.length || 0)
    const half = ((chars * 8.2 + code * 8.6 + 25) * labelScale) / 2
    p.body = p.box
    const left = Math.min(p.box.x, -half)
    const right = Math.max(p.box.x + p.box.width, half)
    const top = Math.min(p.box.y, p.label - 12 * labelScale)
    const bottom = Math.max(p.box.y + p.box.height, p.label + 12 * labelScale)
    p.box = { x: left, y: top, width: right - left, height: bottom - top }
  }
  const occupied = [board]
  const custom = items.filter((p) => positions[p.kind]?.wide === wide)
  for (const p of [...custom, ...items.filter((p) => !custom.includes(p))]) {
    const requested = custom.includes(p) ? positions[p.kind] : p
    if (custom.length) Object.assign(p, nearest(p, requested, occupied, bounds))
    occupied.push(rectangle(p))
  }
  if (moving) {
    const item = items.find((p) => p.kind === moving.kind)
    if (item) Object.assign(item, moving)
  }
  return {
    board,
    boardPins,
    bounds,
    items,
    stack,
    wide,
    lx,
    ly,
    scale,
    lScale,
    labelScale,
    custom: custom.length > 0 || !!moving,
  }
}

export function rectangle(item) {
  const { x, y, width, height } = item.box
  return { x: item.x + x, y: item.y + y, width, height }
}

// Keep plugs and device bodies reachable. Pick the closest clear spot on
// either axis, preferring the current viewport when adding another sensor.
export function nearest(item, point, obstacles, bounds) {
  const { x, y, width, height } = item.box
  const [bx, by, w, h] = bounds
  const gaps = obstacles.map((b, i) => {
    const g = i ? 4 : 42
    return {
      l: b.x - x - width - g,
      r: b.x + b.width - x + g,
      t: b.y - y - height - g,
      b: b.y + b.height - y + g,
    }
  })
  const cx = point.x,
    cy = point.y
  let best = Infinity,
    result = { x: cx, y: cy }
  for (const u of [cx, ...gaps.flatMap((g) => [g.l, g.r])])
    for (const v of [cy, ...gaps.flatMap((g) => [g.t, g.b])]) {
      if (gaps.some((g) => u > g.l && u < g.r && v > g.t && v < g.b)) continue
      const extra = Math.max(0, bx - u - x, u + x + width - bx - w, by - v - y, v + y + height - by - h)
      const score = (u - cx) ** 2 + (v - cy) ** 2 + extra ** 2 * 1.6
      if (score < best) {
        best = score
        result = { x: u, y: v }
      }
    }
  return result
}

export function terminalPoints(items, devices) {
  return items.flatMap((p) => {
    const d = devices.find((d) => d.kind === p.kind)
    return d.terminals.map((t) => {
      const a = t.label === 'A',
        led = p.kind === 'led'
      return {
        ...t,
        kind: p.kind,
        name: d.name,
        key: p.kind + '/' + t.label,
        x: p.x + (led ? (a ? -11 : 12) : -85) * p.scale,
        y: p.y + (led ? (a ? 90 : 114) : t.y) * p.scale,
        side: led ? 'bottom' : 'left',
        scale: p.scale,
      }
    })
  })
}
