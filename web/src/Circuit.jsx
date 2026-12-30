import React, { useState, useRef, useEffect, useImperativeHandle, useLayoutEffect } from 'react'
import {
  Minus,
  Plus,
  Scan,
  Sun,
  SunDim,
  ChevronDown,
  Cpu,
  Cable,
  Undo2,
  LayoutGrid,
  Unplug,
  X,
  CircleCheck,
  Grid3X3,
} from 'lucide-react'
import BluePill, { topPins, bottomPins } from './BluePill'
import { LED, Wire, Sensor, Materials, Plug } from './Parts'
import { contacts, ledLevel } from './wiring'
import { geometry, terminalPoints, rectangle, nearest } from './layout'
import { PatchWires, PinTargets, Lead, PinName } from './PatchPanel'
import { catalog } from './hardware'
import './circuit.css'

const signal = ['var(--wire-blue)', '#95d7f0'],
  hot = ['#ff7800', '#ff7800'],
  ground = ['var(--wire-ground-edge)', 'var(--wire-ground)'],
  lamp = ['var(--wire-blue)', 'var(--wire-blue)'],
  echo = ['var(--wire-blue)', '#74bce0']
function Label({ x, y, name, pin, scale }) {
  const w = pin.length * 8.6 + 14
  const n = name.length * 8.2 + 5
  return (
    <g
      className="circuitLabel"
      transform={`translate(${x} ${y}) scale(${scale}) translate(${-(n + w) / 2} 0)`}
    >
      <text className="circuitName" y="5.7" textAnchor="end" x={n - 5}>
        {name}
      </text>
      <rect className="circuitTag" x={n + 4} y="-11" width={w} height="22" rx="5" />
      <text className="circuitPin" x={n + w / 2 + 4} y="4.8" textAnchor="middle">
        {pin}
      </text>
    </g>
  )
}
const pinY = (name, left = false) => 54 + 22 * (left ? bottomPins : topPins).indexOf(name)
const wireColors = {
  MOSI: lamp,
  MISO: echo,
  SCK: signal,
  CS: ['#ff7800', '#fffdf3'],
  EC: echo,
  SDA: echo,
  SCL: signal,
  TR: signal,
  S: signal,
  GND: ground,
  '3V3': hot,
  '5V': hot,
}

function wireName({ pad, label }) {
  return (
    { GND: 'Ground', '3V3': '3.3 V', '5V': '5 V' }[pad] ??
    pad + ' ' + ({ EC: 'echo · level shifted', TR: 'trigger', S: 'signal' }[label] ?? label)
  )
}

function endpoints(stack, scale) {
  return stack.flatMap((s) => contacts(s).map((c) => ({ ...c, x: s.x, y: s.y + c.y * scale })))
}

function fromRight(start, rail, end, x) {
  const r = Math.min(9, Math.abs(end - start) / 2)
  const dy = end > start ? r : -r
  if (r < 6) return `M244 ${start}H${rail - 12}C${rail} ${start} ${rail} ${end} ${rail + 12} ${end}H${x}`
  return `M244 ${start}H${rail - r}q${r} 0 ${r} ${dy}V${end - dy}q0 ${dy} ${r} ${dy}H${x}`
}

// PB6/PB7 and 5 V exit the opposite header. Keep them parallel around the
// bottom of the board and clear of the SWD header.
function fromLeft(pad, rail, end, x) {
  const n = ['5V', 'PB7', 'PB6'].indexOf(pad)
  return `M90 ${pinY(pad, true)}H${50 - n * 12}q-10 0 -10 10V${507 + n * 10}q0 10 10 10H${rail - 10}q10 0 10 -10V${end + 10}q0 -10 10 -10H${x}`
}

function Wiring({ stack, scale, ly, lScale }) {
  const lines = endpoints(stack, scale)
  const left = lines.filter((c) => ['5V', 'PB6', 'PB7'].includes(c.pad))
  const signals = lines.filter((c) => c.pad.startsWith('PA'))
  const supply = lines.filter((c) => c.pad === '3V3')
  const gnd = lines.filter((c) => c.pad === 'GND')
  // Each wire has its own vertical run. Supply and ground use shared rails
  // with a branch for each additional breakout.
  const right = stack.length > 1 ? 369 : 357
  const gap = Math.min(16, (right - 275) / (left.length + signals.length + 3))
  const multi = stack.length > 1
  const groundX = right - (multi ? left.length : 2) * gap
  const powerX = groundX - gap
  const ledX = multi ? powerX - (signals.length + 1) * gap : right
  const leftX = multi ? groundX + gap : 275

  // Cross the return wires above their bends so the LED leads stay distinct.
  const ledPath = (pad, endY, endX) => {
    const cathode = pad === 'GND'
    const rail = cathode ? ledX - gap : ledX
    const tip = cathode ? 'q6 0 6 -6v-5' : 'q6 0 6 -6v-8'
    if (!left.length || stack.length < 3) return fromRight(pinY(pad), rail, endY, endX - 6) + tip
    const bend = cathode ? 383 : 394
    const cross = ly - (cathode ? 10 : 22)
    return fromRight(pinY(pad), rail, cross, bend - 9) + `q9 0 9 9V${endY - 9}q0 9 9 9H${endX - 6}` + tip
  }
  const rails = (taps, name, y, rail, color) =>
    taps.map((t, i) => <Wire key={i} name={name} color={color} d={fromRight(y, rail, t.y, t.x)} />)
  return (
    <>
      {left.map(({ pad, label, x, y }, i) => (
        <Wire
          key={pad}
          name={wireName({ pad, label })}
          color={wireColors[label] ?? wireColors[pad]}
          d={fromLeft(pad, leftX + i * gap, y, x)}
        />
      ))}
      {signals.map(({ pad, label, x, y }, i) => (
        <Wire
          key={pad}
          name={wireName({ pad, label })}
          color={wireColors[label]}
          d={fromRight(pinY(pad), powerX - (signals.length - i) * gap, y, x)}
        />
      ))}
      {rails(supply, '3.3 V', pinY('3V3'), powerX, hot)}
      {rails(gnd, 'Ground', pinY('GND') + 22, groundX, ground)}
      <Wire
        color={ground}
        name="LED cathode · GND"
        d={ledPath('GND', ly + 119 * lScale, 460 + 11.7 * lScale)}
      />
      <Wire
        color={lamp}
        name="PB0 through 330 Ω"
        d={ledPath('PB0', ly + 90 * lScale, 460 - 11.4 * lScale)}
      />
      {left.map(({ pad }) => (
        <Plug key={pad} x={90} y={pinY(pad, true)} left />
      ))}
      {signals.map(({ pad }) => (
        <Plug key={pad} x={244} y={pinY(pad)} />
      ))}
      {supply.length > 0 && <Plug x={244} y={pinY('3V3')} />}
      {gnd.length > 0 && <Plug x={244} y={pinY('GND') + 22} />}
      <Plug x={244} y={pinY('PB0')} />
      <Plug x={244} y={pinY('GND')} />
    </>
  )
}

// A horizontal layout keeps the board legible on a short, wide workbench.
// The same physical pin lists and breakout contact order drive both views.
function WideWiring({ stack, scale, lx, ly }) {
  const lines = endpoints(stack, scale)
  const bottom = ['5V', 'PB7', 'PB6']
  const pins = [...new Set(lines.map((c) => c.pad).filter((p) => !bottom.includes(p)))].sort(
    (a, b) => pinY(a) - pinY(b),
  )
  const ports = {}
  for (const pad of [...pins, ...bottom.filter((p) => lines.some((c) => c.pad === p)), 'PB0']) {
    const below = bottom.includes(pad)
    const x = pinY(pad, below) - 33 + (pad === 'GND' ? 22 : 0)
    ports[pad] = { x, y: below ? 239 : 85, below }
  }
  ports.ledGround = { x: 21, y: 85 }
  return (
    <>
      {lines.map(({ pad, label, x, y }, i) => {
        const { x: head, y: row, below } = ports[pad]
        const index = (below ? bottom : pins).indexOf(pad)
        const rail = below ? 546 + index * 10 : 556 - index * 10
        const level = below ? 272 + index * 10 : 2 + index * 9
        const r = below ? -8 : 8
        return (
          <Wire
            key={i}
            name={wireName({ pad, label })}
            color={wireColors[label] ?? wireColors[pad]}
            d={`M${head} ${row}V${level + r}q0 ${-r} 8 ${-r}H${rail - 8}q8 0 8 ${r}V${y - r}q0 ${r} 8 ${r}H${x}`}
          />
        )
      })}
      <Wire
        color={ground}
        name="LED cathode · GND"
        d={`M21 85V-10q0-10 10-10H${lx + 66}q10 0 10 10V${ly + 109}q0 10-10 10H${lx + 17.7}q-6 0-6-6v-5`}
      />
      <Wire
        color={lamp}
        name="PB0 through 330 Ω"
        d={`M${ports.PB0.x} 85V1q0-10 10-10H${lx - 94}q10 0 10 10V${ly + 80}q0 10 10 10H${lx - 17.4}q6 0 6-6v-8`}
      />
      {Object.entries(ports).map(([name, { x, y, below }]) => (
        <g key={name} transform={`translate(${x} ${y}) rotate(${below ? 90 : -90})`}>
          <Plug x={0} y={0} />
        </g>
      ))}
    </>
  )
}

const arrows = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
function Part({ item, sensor, device, out, wide, labelScale, change, open, move, moving }) {
  const { kind, x, y, label, scale, index } = item
  const led = kind === 'led',
    button = kind === 'button'
  const name = device.name
  return (
    <g
      className={'svgAction movable' + (moving ? ' moving' : '')}
      data-part={kind}
      tabIndex={0}
      role="button"
      aria-label={led ? 'Red LED ' + out + ' percent' : name + ' on ' + device.pin}
      aria-description="Drag or use the arrow keys to move. Hold Shift for small steps."
      onClick={(e) => {
        if (e.detail === 0 && !button) open(item)
      }}
      onKeyDown={(e) => {
        if (Object.hasOwn(arrows, e.key)) {
          e.preventDefault()
          const [dx, dy] = arrows[e.key],
            n = e.shiftKey ? 3 : 18
          move(item, { x: x + dx * n, y: y + dy * n })
        } else if ([' ', 'Enter'].includes(e.key)) {
          e.preventDefault()
          if (button) change(index, true)
          else open(item)
        }
      }}
      onKeyUp={() => button && change(index, false)}
      onBlur={() => button && sensor.value && change(index, false)}
    >
      <title>
        {name +
          ' · Drag to move · ' +
          (device.issue || (led ? out + '% · 330 Ω series resistor' : catalog[kind].detail))}
      </title>
      <g
        className="circuitPart"
        transform={`translate(${led ? x : x - 77 * scale} ${y}) scale(${scale})`}
      >
        {led ? <LED brightness={out} /> : <Sensor {...sensor} />}
      </g>
      <g className={device.ready ? '' : 'openLabel'}>
        <Label
          x={x}
          y={y + label}
          scale={wide && led ? Math.min(1.13, labelScale) : labelScale}
          name={name}
          pin={device.pin}
        />
      </g>
    </g>
  )
}

function Assembly({
  layout,
  terminals,
  wiring,
  sensors,
  frame,
  onReset,
  onPin,
  openPart,
  change,
  move,
  moving,
  selected,
  hover,
  choose,
  remove,
  preview,
}) {
  const { wide, boardPins, items, labelScale } = layout
  const { manual, devices } = wiring
  const WiringView = wide ? WideWiring : Wiring
  const out = ledLevel(frame, wiring.ledPin)
  return (
    <>
      <Materials />
      <g transform={wide ? 'translate(0 72)' : 'translate(257 33) rotate(90)'}>
        <BluePill
          led={frame?.pins?.PC13 === 0}
          power={!!frame}
          onReset={onReset}
          onPin={manual ? undefined : onPin}
        />
      </g>
      {manual || layout.custom ? (
        <PatchWires {...{ layout, terminals, manual, wireColors, selected, remove }} />
      ) : (
        <WiringView {...layout} />
      )}
      {items.map((item) => (
        <Part
          key={item.kind}
          {...{ item, wide, labelScale, out, change, move }}
          moving={item.kind === moving?.kind}
          open={openPart}
          sensor={sensors[item.index]}
          device={devices.find((d) => d.kind === item.kind)}
        />
      ))}
      {manual && (
        <>
          <PinTargets
            targets={[...boardPins, ...terminals]}
            {...{ selected, hover, terminals, choose }}
          />
          <Lead {...preview} />
        </>
      )}
    </>
  )
}

function toLocal(svg, e) {
  return new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
}
function findEndpoint(el) {
  return el.closest?.('[data-socket]')?.dataset.socket
}

export function Circuit(props) {
  const { wiring, sensors, open, change, onPin, openSensor, update, dropRef, notify } = props
  const { manual, devices, positions } = wiring
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState([0, 0])
  const [moving, setMoving] = useState(null),
    [placement, setPlacement] = useState(null)
  const [selected, select] = useState(''),
    [hover, setHover] = useState(''),
    [cursor, setCursor] = useState(null)
  const scene = useRef(),
    drag = useRef()
  const [{ width, height }, resize] = useState({ width: 600, height: 545 })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width && height) resize({ width, height })
    })
    observer.observe(scene.current)
    return () => observer.disconnect()
  }, [])
  const isWide = (count) => count <= 2 && width / height > (count ? 2 : 1.7) && height < 415
  const wide = isWide(sensors.length)
  const layout = geometry(sensors, width, height, wide, positions, moving)
  const { items, boardPins, bounds, board } = layout
  const terminals = terminalPoints(items, devices)
  const all = [...terminals, ...boardPins]
  const point = (key) => (key ? all.find((p) => (p.key ?? p.id) === key) : null)
  const from = point(selected),
    to = point(hover)
  const faults = devices.filter((d) => !d.ready)
  const bad = terminals.find((t) => t.id && t.error)
  const connected = terminals.filter((t) => t.id).length
  const movedSignal = terminals.find((t) => t.id && !t.error && t.pin !== t.pad)
  const sceneScale = zoom * Math.min(width / bounds[2], height / bounds[3])

  function clearSelection() {
    select('')
    setCursor(null)
    setHover('')
  }
  useEffect(() => {
    clearSelection()
  }, [manual, sensors.length])
  function remove(t) {
    wiring.connect(t.kind, t.label, '')
    clearSelection()
  }
  function choose(key, first = selected) {
    const a = point(first),
      b = point(key)
    setCursor(null)
    if (!b) return
    if (a === b) {
      if (a.kind && a.id) remove(a)
      else clearSelection()
    } else if (!a || !!a.kind === !!b.kind) select(key)
    else {
      const t = a.kind ? a : b,
        pin = a.kind ? b : a
      wiring.connect(t.kind, t.label, pin.id)
      clearSelection()
    }
  }
  const actionRef = useRef()
  actionRef.current = (e) => {
    if (document.querySelector('dialog[open]')) return
    if (e.key === 'Escape') {
      cancel()
      clearSelection()
    } else if (
      from &&
      ['Delete', 'Backspace'].includes(e.key) &&
      from.kind &&
      from.id &&
      !e.target.closest('input, textarea, [contenteditable=true]')
    ) {
      e.preventDefault()
      remove(from)
    }
  }
  useEffect(() => {
    const key = (e) => actionRef.current(e)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      clearTimeout(drag.current?.timer)
    }
  }, [])
  function openPart(item) {
    clearSelection()
    if (item.kind === 'led') return wiring.ledPin ? onPin(wiring.ledPin) : open('wiring')
    openSensor(item.index)
  }
  function move(item, location) {
    // Limit accidental flicks. A pan or zoom-out exposes more space to place parts.
    const screen = scene.current.parentElement.getBoundingClientRect()
    const limits = scene.current.getScreenCTM().inverse()
    const lo = new DOMPoint(screen.left, screen.top).matrixTransform(limits)
    const hi = new DOMPoint(screen.right, screen.bottom).matrixTransform(limits)
    const clamp = (v, l, h) => (l > h ? (l + h) / 2 : Math.min(h, Math.max(l, v)))
    location = {
      x: clamp(location.x, lo.x - item.box.x, hi.x - item.box.x - item.box.width),
      y: clamp(location.y, lo.y - item.box.y, hi.y - item.box.y - item.box.height),
    }
    const obstacles = [
      board,
      ...items.filter((p) => p.kind !== item.kind && positions[p.kind]?.wide === wide).map(rectangle),
    ]
    const next = nearest(item, location, obstacles, bounds)
    wiring.move(item.kind, { ...next, wide })
  }
  function fit(reset = false) {
    setZoom(1)
    setPan([0, 0])
    if (reset || !layout.custom) return
    const [x, y, w, h] = bounds
    const scale = Math.min(width / w, height / h)
    const boxes = items.map(rectangle)
    const cx = x + w / 2,
      cy = y + h / 2
    const extX = Math.max(...boxes.map((b) => Math.abs(b.x + b.width / 2 - cx) + b.width / 2 + 26))
    const extY = Math.max(...boxes.map((b) => Math.abs(b.y + b.height / 2 - cy) + b.height / 2 + 36))
    const z = Math.min(1, width / (scale * extX * 2), height / (scale * extY * 2))
    if (z < 0.98) setZoom(z)
  }
  // Recover the entire custom circuit on load and on orientation changes.
  useLayoutEffect(() => {
    fit()
  }, [wide, width, height])
  function adjust(v) {
    setZoom((z) => Math.min(4, Math.max(0.35, z + v)))
  }
  function targetAt(e, location, start) {
    const direct = findEndpoint(document.elementFromPoint(e.clientX, e.clientY) || {})
    if (direct) return direct
    let best = (e.pointerType === 'touch' ? 22 : 13) / scene.current.getScreenCTM().a
    let key = ''
    for (const p of all) {
      if (start && !!p.kind === !!start.kind) continue
      const d = Math.hypot(location.x - p.x, location.y - p.y)
      if (d < best) {
        best = d
        key = p.key ?? p.id
      }
    }
    return key
  }
  function down(e) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return
    const socket = findEndpoint(e.target) || (from && targetAt(e, toLocal(scene.current, e), from))
    const kind = e.target.closest('[data-part]')?.dataset.part
    if (!socket && !kind && e.target.closest('[role=button],button')) return
    const item = items.find((p) => p.kind === kind)
    const d = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: toLocal(scene.current, e),
      pan,
      item,
      socket,
      first: selected,
    }
    if (!socket) clearSelection()
    if (kind === 'button')
      d.timer = setTimeout(() => {
        if (drag.current === d && !d.moved) {
          d.pressed = true
          change(item.index, true)
        }
      }, 130)
    drag.current = d
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function travel(e) {
    const d = drag.current
    if (d && e.pointerId !== d.id) return
    if (!d && !manual) return
    if (d && !d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return
    const p = toLocal(scene.current, e)
    if (!d) {
      setHover(from ? targetAt(e, p, from) : findEndpoint(e.target) || '')
      if (from) setCursor(p)
      return
    }
    d.moved = true
    if (d.socket) {
      select(d.socket)
      setHover(targetAt(e, p, point(d.socket)))
      setCursor(p)
    } else if (d.item) {
      clearTimeout(d.timer)
      if (d.pressed) {
        change(d.item.index, false)
        d.pressed = false
      }
      setMoving({ kind: d.item.kind, x: d.item.x + p.x - d.start.x, y: d.item.y + p.y - d.start.y })
    } else setPan([d.pan[0] + e.clientX - d.x, d.pan[1] + e.clientY - d.y])
  }
  function cancel() {
    const d = drag.current
    if (!d) return
    clearTimeout(d.timer)
    if (d.pressed) change(d.item.index, false)
    drag.current = null
    setMoving(null)
    clearSelection()
  }
  function up(e) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const p = toLocal(scene.current, e)
    const moved = d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5
    drag.current = null
    clearTimeout(d.timer)
    if (d.socket) {
      if (!moved) choose(d.socket, d.first)
      else {
        const key = targetAt(e, p, point(d.socket))
        if (key && key !== d.socket) choose(key, d.socket)
        else clearSelection()
      }
    } else if (d.item) {
      if (d.pressed) change(d.item.index, false)
      if (moved) {
        move(d.item, { x: d.item.x + p.x - d.start.x, y: d.item.y + p.y - d.start.y })
        setMoving(null)
      } else if (d.item.kind === 'button') {
        if (!d.pressed) {
          change(d.item.index, true)
          setTimeout(() => change(d.item.index, false), 100)
        }
      } else openPart(d.item)
    }
  }

  useImperativeHandle(dropRef, () => (action, part, e) => {
    setPlacement(null)
    if (action === 'cancel') return
    const svg = scene.current
    const r = svg.parentElement.getBoundingClientRect()
    if (
      !r.width ||
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      return false
    const parts = [...sensors, part]
    const nextWide = isWide(parts.length)
    const next = geometry(parts, width, height, nextWide, positions)
    const sensor = next.items.find((p) => p.kind === part.kind)
    // The automatic layout can rotate or rescale as a new board is added.
    const [x, y, w, h] = next.bounds
    const rect = svg.getBoundingClientRect()
    const scale = Math.min(rect.width / w, rect.height / h)
    const clientX = Math.max(
      r.left - sensor.box.x * scale,
      Math.min(e.clientX, r.right - (sensor.box.x + sensor.box.width) * scale),
    )
    const clientY = Math.max(
      r.top - sensor.box.y * scale,
      Math.min(e.clientY, r.bottom - (sensor.box.y + sensor.box.height) * scale),
    )
    const point = {
      x: x + w / 2 + (clientX - rect.x - rect.width / 2) / scale,
      y: y + h / 2 + (clientY - rect.y - rect.height / 2) / scale,
    }
    const loc = nearest(
      sensor,
      point,
      [
        next.board,
        ...next.items
          .filter((i) => i.kind !== part.kind && positions[i.kind]?.wide === nextWide)
          .map(rectangle),
      ],
      next.bounds,
    )
    if (action === 'drop') {
      update(parts, { ...loc, wide: nextWide })
      clearSelection()
      notify(
        catalog[part.kind].name +
          (manual ? ' added · Select a terminal to start wiring' : ' connected to ' + part.pin),
      )
    } else {
      const pos = toLocal(svg, {
        clientX: rect.x + rect.width / 2 + (loc.x - x - w / 2) * scale,
        clientY: rect.y + rect.height / 2 + (loc.y - y - h / 2) * scale,
      })
      setPlacement({ part, x: pos.x, y: pos.y, scale: (sensor.scale * scale) / sceneScale })
    }
    return true
  })
  const describe = (p) => (p?.kind ? p.name + ' ' + p.label : p?.name)
  const hint = from
    ? describe(from) +
      ' → ' +
      (to && !!to.kind !== !!from.kind
        ? describe(to)
        : from.kind
          ? 'Choose a board pin'
          : 'Choose a terminal')
    : to
      ? describe(to) + (to.kind && to.id ? ' → ' + to.pin : '')
      : bad
        ? bad.name + ' ' + bad.label + ' · ' + bad.error
        : !connected
          ? 'Choose a terminal, then a board pin'
          : faults.length
            ? terminals.length - connected + ' open · Tap two pins to connect'
            : movedSignal
              ? movedSignal.name + ' → ' + movedSignal.pin + ' · Match this pin in C'
              : 'All wired · Tap a wire to remove'
  return (
    <div className={'canvas' + (manual ? ' manual' : '') + (placement ? ' receiving' : '')}>
      <div className="canvasTop">
        <button
          className="boardName"
          onClick={() => open('board')}
          title="Board and pinout"
          aria-label="STM32 Blue Pill"
        >
          <Cpu size={18} />
          <span>STM32 Blue Pill</span>
          <ChevronDown size={15} />
        </button>
        <div className="wireMode" role="group" aria-label="Wiring mode">
          {['Auto', 'Manual'].map((name, i) => (
            <button
              key={name}
              aria-pressed={manual === !!i}
              aria-label={name + ' wiring'}
              title={
                i
                  ? 'Manual wiring · Connect the pins yourself'
                  : 'Automatic wiring · Connect every device'
              }
              onClick={() => {
                if (manual !== !!i) wiring.toggle()
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          className="compact add"
          onClick={() => {
            clearSelection()
            open('sensors')
          }}
        >
          <Plus size={16} />
          Add sensor
        </button>
      </div>
      <div
        className="scene"
        onPointerDown={down}
        onPointerMove={travel}
        onPointerUp={up}
        onLostPointerCapture={(e) => {
          if (e.pointerId === drag.current?.id) cancel()
        }}
        onPointerCancel={cancel}
        onPointerLeave={() => {
          if (!drag.current) {
            setHover('')
            setCursor(null)
          }
        }}
      >
        <svg
          ref={scene}
          viewBox={bounds.join(' ')}
          width="100%"
          height="100%"
          style={{ transform: `translate(${pan[0]}px,${pan[1]}px) scale(${zoom})` }}
          aria-label="STM32F103C8T6 board and connected peripherals"
        >
          <Assembly
            {...props}
            {...{ layout, terminals, openPart, move, moving, selected, hover, choose, remove }}
            preview={{ from, to: to && from && !!to.kind !== !!from.kind ? to : null, cursor }}
          />
          {manual && to && !moving && !placement && <PinName p={to} scale={sceneScale} />}
          {placement && (
            <g
              className="dropPreview"
              transform={`translate(${placement.x} ${placement.y}) scale(${placement.scale}) translate(-77 0)`}
            >
              <rect
                x="-23"
                y="-50"
                width="195"
                height="103"
                rx="14"
                fill="var(--blue-soft)"
                stroke="var(--blue)"
                strokeWidth="2"
                strokeDasharray="5 6"
              />
              <Sensor {...placement.part} />
            </g>
          )}
        </svg>
      </div>
      {manual && (
        <div className={'wireHint' + (bad && !from ? ' warn' : '')}>
          {from ? (
            <button onClick={clearSelection} aria-label="Cancel wire" title="Cancel wire (Esc)">
              <X size={15} />
            </button>
          ) : !faults.length ? (
            <CircleCheck size={16} />
          ) : (
            <Cable size={16} />
          )}
          <span role="status" title={hint}>
            {hint}
          </span>
          {from?.kind && from.id ? (
            <button onClick={() => remove(from)}>Unplug</button>
          ) : (
            <button
              className="clearLeads"
              disabled={!connected}
              title="Clear wires and practice from scratch"
              aria-label="Clear wires"
              onClick={() => {
                clearSelection()
                wiring.clear()
              }}
            >
              <Unplug size={15} />
              <span>Clear wires</span>
            </button>
          )}
        </div>
      )}
      <div className="canvasBottom">
        <div className="zoom">
          <button title="Zoom out" disabled={zoom <= 0.35} onClick={() => adjust(-0.25)}>
            <Minus />
          </button>
          <button className="percent" onClick={() => fit(true)} title="Reset zoom">
            {Math.round(zoom * 100)}%
          </button>
          <button title="Zoom in" disabled={zoom >= 4} onClick={() => adjust(0.25)}>
            <Plus />
          </button>
          <i />
          <button title="Fit circuit" onClick={() => fit()}>
            <Scan />
          </button>
        </div>
        <div className="canvasTools">
          <button
            className="compact breadLink"
            title="Breadboard"
            aria-label="Breadboard"
            onClick={props.onBreadboard}
          >
            <Grid3X3 size={17} />
            <span>Breadboard</span>
          </button>
          {(manual || wiring.canUndo) && (
            <button
              className="compact"
              title="Undo circuit change"
              aria-label="Undo circuit change"
              disabled={!wiring.canUndo}
              onClick={() => {
                clearSelection()
                wiring.undo()
              }}
            >
              <Undo2 size={17} />
            </button>
          )}
          {Object.keys(positions).length > 0 && (
            <button
              className="compact"
              title="Reset layout"
              aria-label="Reset layout"
              onClick={() => {
                clearSelection()
                wiring.arrange()
                fit(true)
              }}
            >
              <LayoutGrid size={16} />
            </button>
          )}
          <button
            className="compact wires"
            aria-label="Wiring"
            title="Wiring"
            onClick={() => {
              clearSelection()
              open('wiring')
            }}
          >
            <Cable size={16} />
            <span>Wiring</span>
            {manual && !!faults.length && <b>{faults.length}</b>}
          </button>
        </div>
      </div>
    </div>
  )
}

export function Control({ s, device, onChange, onOpen }) {
  const c = catalog[s.kind],
    Icon = c.icon
  const percent = ((s.value - c.min) / (c.max - c.min)) * 100
  return (
    <div className="sensorControl">
      <button className={'spec ' + s.kind} title={'Configure ' + c.name} onClick={onOpen}>
        <span>
          <Icon size={20} />
        </span>
        <span>
          {c.control}
          <small className={device.ready ? undefined : 'openInput'} title={device.issue || undefined}>
            {device.pin}
          </small>
        </span>
      </button>
      {s.kind === 'motion' ? (
        <button
          className={'compact switch ' + (s.value ? 'on' : '')}
          role="switch"
          aria-checked={s.value}
          onClick={() => onChange(!s.value)}
        >
          <span />
          {s.value ? 'Detected' : 'No motion'}
        </button>
      ) : s.kind === 'button' ? (
        <button
          className={'compact hold ' + (s.value ? 'on' : '')}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            onChange(true)
          }}
          onLostPointerCapture={() => onChange(false)}
          onKeyDown={(e) => [' ', 'Enter'].includes(e.key) && onChange(true)}
          onKeyUp={() => onChange(false)}
          onBlur={() => onChange(false)}
        >
          {s.value ? 'Pressed' : 'Press & hold'}
        </button>
      ) : (
        <div className="scale">
          {s.kind === 'light' ? <SunDim size={19} /> : <small>{c.min}</small>}
          <input
            type="range"
            min={c.min}
            max={c.max}
            step={c.step ?? 1}
            value={s.value}
            aria-label={c.control}
            onChange={(e) => onChange(+e.target.value)}
            style={{ '--fill': percent + '%' }}
          />
          {s.kind === 'light' ? <Sun size={18} /> : <small>{c.max}</small>}
          {s.kind === 'tmp102' || s.kind === 'mcp3008' ? (
            <PreciseInput value={s.value} config={c} onChange={onChange} />
          ) : (
            <output>
              {s.value}
              {c.unit}
            </output>
          )}
        </div>
      )}
    </div>
  )
}

// The two bus devices have many more legal values than pixels on the slider.
function PreciseInput({ value, config, onChange }) {
  const [draft, setDraft] = useState(null)
  const { name, min, max, step = 1, unit } = config
  return (
    <label className="preciseInput" title={`Type a value from ${min} to ${max}. Press Enter to apply.`}>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        aria-label={name + ' value'}
        value={draft ?? value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.currentTarget.value = String(value)
            e.currentTarget.blur()
          }
        }}
        onBlur={(e) => {
          const v = e.currentTarget.valueAsNumber
          if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, Math.round(v / step) * step)))
          setDraft(null)
        }}
        style={{ width: step === 1 ? '4.4ch' : '8.4ch' }}
      />
      <span>{unit.trim()}</span>
    </label>
  )
}
