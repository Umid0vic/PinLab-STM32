// SVG coordinates. Box edges are legal tracks, their interiors are keep-out areas.
const normals = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }
// In a dense stack, taps from the same supply share a trunk while the eight
// analog inputs keep separate tracks in their physical order on the board.
const rails = ['PA7', 'PA6', 'PA5', 'PA4', 'PA3', 'PA2', 'PA1', 'PA0', '3V3', 'GND']

function expand({ x, y, width, height }, dx, dy = dx) {
  return { left: x - dx, right: x + width + dx, top: y - dy, bottom: y + height + dy }
}

function clear(x1, y1, x2, y2, boxes) {
  const x = Math.min(x1, x2),
    right = Math.max(x1, x2)
  const y = Math.min(y1, y2),
    bottom = Math.max(y1, y2)
  for (const box of boxes) {
    if (right > box.left && x < box.right && bottom > box.top && y < box.bottom) return false
  }
  return true
}

function path(points) {
  // Coalesce the many small collinear edges of a track before rounding its corners.
  const line = []
  for (const p of points) {
    const b = line.at(-1),
      a = line.at(-2)
    if (b && b.x === p.x && b.y === p.y) continue
    if (a && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) line.pop()
    line.push(p)
  }
  let d = `M${line[0].x} ${line[0].y}`
  for (let i = 1; i < line.length - 1; i++) {
    const a = line[i - 1],
      b = line[i],
      c = line[i + 1]
    const dx = b.x - a.x,
      dy = b.y - a.y,
      ex = c.x - b.x,
      ey = c.y - b.y
    const radius = Math.min(9, (Math.abs(dx) + Math.abs(dy)) / 2, (Math.abs(ex) + Math.abs(ey)) / 2)
    d += `L${b.x - Math.sign(dx) * radius} ${b.y - Math.sign(dy) * radius}`
    d += `Q${b.x} ${b.y} ${b.x + Math.sign(ex) * radius} ${b.y + Math.sign(ey) * radius}`
  }
  return d + `L${line.at(-1).x} ${line.at(-1).y}`
}

// The only useful places to turn are the leads and the padded edges of a part.
// This grid depends on the number of parts, not the canvas resolution. Remember
// the incoming axis so a short zigzag loses to a slightly longer straight run.
function detour(a, b, source, target, boxes) {
  const tracks = (s, t, lo, hi) => {
    const edges = boxes.length ? boxes.flatMap((r) => [r[lo], r[hi]]) : [s - 18, s + 18, t - 18, t + 18]
    return [...new Set([s, t, ...edges])].sort((u, v) => u - v)
  }
  const xs = tracks(a.x, b.x, 'left', 'right'),
    ys = tracks(a.y, b.y, 'top', 'bottom')
  const w = xs.length
  const index = (p) => ys.indexOf(p.y) * w + xs.indexOf(p.x)
  const first = index(a),
    last = index(b)
  const count = 2 * w * ys.length
  const previous = new Int32Array(count).fill(-1)
  const cost = new Float64Array(count).fill(Infinity)
  const queued = new Uint8Array(count)
  const start = 2 * first + Math.abs(source[1])
  const queue = [start]
  cost[start] = 0
  let best = Infinity,
    finish = -1
  for (let i = 0; i < queue.length; i++) {
    const state = queue[i],
      pos = state >> 1
    const col = pos % w,
      row = Math.floor(pos / w)
    const x = xs[col],
      y = ys[row]
    queued[state] = 0
    if (pos === last) {
      const total = cost[state] + ((state & 1) === Math.abs(target[1]) ? 0 : 20)
      if (total < best) {
        best = total
        finish = state
      }
      continue
    }
    if (cost[state] + Math.abs(x - b.x) + Math.abs(y - b.y) >= best) continue
    for (let dir = 0; dir < 4; dir++) {
      const axis = dir & 1,
        step = dir < 2 ? 1 : -1
      const u = axis ? x : xs[col + step],
        v = axis ? ys[row + step] : y
      if (u === undefined || v === undefined) continue
      const next = pos + (axis ? w : 1) * step
      // Never double back on the pin or the plug.
      if ((pos === first && step === -source[axis]) || (next === last && step === target[axis])) continue
      const id = 2 * next + axis
      const score = cost[state] + Math.abs(u - x) + Math.abs(v - y) + ((state & 1) === axis ? 0 : 20)
      if (score >= cost[id] || !clear(x, y, u, v, boxes)) continue
      cost[id] = score
      previous[id] = state
      if (!queued[id]) {
        queued[id] = 1
        queue.push(id)
      }
    }
  }
  if (finish < 0) return null
  const result = []
  for (let i = finish; i !== -1; i = previous[i]) {
    const pos = i >> 1
    result.push({ x: xs[pos % w], y: ys[Math.floor(pos / w)] })
  }
  return result.reverse()
}

// A lead exits a pin in the direction of its side. Include the destination in
// obstacles if possible, so wires routed around it clear the whole module.
export function routeWire(start, end, board, lane = 0, obstacles = []) {
  const source = normals[start.side],
    target = normals[end.side]
  const horizontal = board.width > board.height
  const crowded = obstacles.length >= 3
  const rail = crowded && start.side === 'right' && end.side === 'left' ? rails.indexOf(start.name) : -1
  const bus = start.side === 'left' ? ['5V', 'PB7', 'PB6'].indexOf(start.name) : -1
  const channel = bus >= 0 ? bus : rail >= 0 ? rail % 6 : lane % 6
  // A connector may protrude a few units beyond its module's bounding box.
  const destination = obstacles.findIndex(
    (r) =>
      r.x + target[0] * 12 <= end.x &&
      r.x + r.width >= end.x &&
      r.y <= end.y &&
      r.y + r.height + target[1] * 12 >= end.y,
  )
  // Try generous spacing, then a narrow channel. During an overlap, relax the
  // other modules first and keep the board protected for as long as possible.
  for (const pass of [0, 1, 2]) {
    const tight = pass === 1 ? 7 + 4 * (channel % 5) : 2
    const side = pass ? tight : 20 + 8 * (start.side === 'top' ? 5 - channel : channel)
    const cap = 24 + 8 * (channel % 3)
    const body = horizontal ? expand(board, cap, side) : expand(board, side, cap)
    const gap = pass ? 6 : 8 + 8 * (channel % 3)
    const boxes = pass === 2 ? [] : obstacles.map((o) => expand(o, gap))
    const a = { x: start.x, y: start.y }
    a[source[0] ? 'x' : 'y'] = body[start.side]
    let lead = end.side === 'left' ? 24 : 10
    if (end.side === 'left' && start.side !== 'right')
      lead += 8 * (start.side === 'top' ? channel : 5 - channel)
    if (crowded && bus >= 0) lead -= 11
    // The LED's staggered bare terminals hang below the package. Wrap
    // each at its own tip instead of extending both past the longer leg.
    if (end.kind === 'led' && boxes[destination]) {
      lead = Math.max(6, 12 * (end.scale ?? 1))
      boxes[destination].bottom = end.y + lead
      // On the wide board keep the LED above the parallel sensor bus.
      if (!pass && horizontal && start.side === 'top') a.y = board.y - (end.label === 'K' ? 92 : 81)
    }
    if (pass) lead = tight
    const b = { x: end.x + lead * target[0], y: end.y + lead * target[1] }
    if (boxes[destination]) {
      if (target[0]) b.x = Math.min(b.x, boxes[destination].left)
      else b.y = Math.max(b.y, boxes[destination].bottom)
    }
    if (!clear(start.x, start.y, a.x, a.y, boxes)) continue
    const others = destination < 0 ? boxes : boxes.filter((_, i) => i !== destination)
    if (!clear(end.x, end.y, b.x, b.y, others) || !clear(end.x, end.y, b.x, b.y, [body])) continue
    boxes.push(body)

    if (!pass && end.kind === 'led' && horizontal && start.side === 'top' && boxes[destination]) {
      const led = boxes[destination]
      const x = end.label === 'K' ? led.right + 8 : led.left - 8
      if (
        clear(a.x, a.y, x, a.y, boxes) &&
        clear(x, a.y, x, b.y, boxes) &&
        clear(x, b.y, b.x, b.y, boxes)
      )
        return path([start, a, { x, y: a.y }, { x, y: b.y }, b, end])
    }

    // Most jumpers face one another. Keep their turns in distinct parallel
    // tracks and skip the grid search entirely when the channel is clear.
    if (start.side === 'right' && end.side === 'left' && a.x <= b.x) {
      const desired =
        rail >= 0
          ? board.x + board.width + 22 + rail * 8.5
          : (board.x + board.width + end.x) / 2 + (channel - 2.5) * 9
      const x = Math.max(a.x, Math.min(b.x, desired))
      if (
        clear(a.x, a.y, x, a.y, boxes) &&
        clear(x, a.y, x, b.y, boxes) &&
        clear(x, b.y, b.x, b.y, boxes)
      )
        return path([start, { x, y: a.y }, { x, y: b.y }, end])
    }
    // Keep 5 V, SDA and SCL together around the nearby SWD end. Going over
    // the USB end can save a few pixels but splits that bundle across the mat.
    if (
      start.side === 'left' &&
      end.side === 'left' &&
      b.x >= body.right &&
      a.y > board.y + board.height / 2 &&
      b.y > body.top &&
      b.y < body.bottom &&
      clear(a.x, a.y, a.x, body.bottom, boxes) &&
      clear(a.x, body.bottom, b.x, body.bottom, boxes) &&
      clear(b.x, body.bottom, b.x, b.y, boxes)
    )
      return path([start, a, { x: a.x, y: body.bottom }, { x: b.x, y: body.bottom }, b, end])
    const route = detour(a, b, source, target, boxes)
    if (route) return path([start, ...route, end])
  }
  // With the plug directly over the board, no completely clear path exists.
  const a = { x: start.x + source[0] * 32, y: start.y + source[1] * 32 }
  const b = { x: end.x + target[0] * 16, y: end.y + target[1] * 16 }
  return path([start, ...detour(a, b, source, target, []), end])
}
