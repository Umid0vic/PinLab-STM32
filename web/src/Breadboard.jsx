import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  Trash2,
  CircleHelp,
  Ellipsis,
  Undo2,
  Redo2,
  Maximize,
  Minimize,
  Plus,
  Minus,
  Scan,
  TriangleAlert,
  Crosshair,
  RotateCw,
  X,
  ChevronRight,
  MousePointer2,
} from 'lucide-react'
import {
  components,
  socket,
  sockets,
  rows,
  footprint,
  newPart,
  validatePart,
  endpointName,
  partLabel,
} from './breadboard.js'
import { BreadScene, formatVoltage } from './BreadScene'
import { BreadDialog, Inspector, PartTray, Tool } from './BreadControls'
import './breadboard.css'

const home = { x: 0, y: 0, z: 1 }
const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }
function near(p, limit = 15) {
  let best
  for (const s of sockets) {
    const d = Math.hypot(s.x - p.x, s.y - p.y)
    if (d <= limit) {
      limit = d
      best = s
    }
  }
  return best?.id
}
function shifted(p, dx, dy) {
  const [a, b] = [socket[p.pins[0]], socket[p.pins.at(-1)]]
  const target = near({ x: a.x + dx, y: a.y + dy }, 27)
  if (!target || socket[target].header) return []
  const h = socket[target]
  const last = rows[h.r + b.r - a.r] + String(h.col + b.col - a.col)
  if (!socket[last] || socket[last].header) return []
  return footprint(p.kind, target, last)
}
function angled(p) {
  const a = socket[p.pins[0]],
    b = socket[p.pins.at(-1)]
  const forward = (b.col - a.col || b.r - a.r) > 0 ? 1 : -1
  const n = Math.max(Math.abs(a.col - b.col), Math.abs(a.r - b.r))
  const end = a.r === b.r ? rows[a.r + forward * n] + String(a.col) : a.row + (a.col - forward * n)
  return footprint(p.kind, a.id, end)
}

export default function Breadboard({
  bread,
  frame,
  power,
  expanded,
  expand,
  project,
  onClose,
  onReset,
  ...projects
}) {
  const { parts, active, commit, press } = bread
  const [page, setPage] = useState('')
  const [view, setView] = useState(home)
  const [scale, resize] = useState(1)
  const [selected, select] = useState('')
  const [tool, setTool] = useState('wire')
  const [anchor, setAnchor] = useState('')
  const [hover, setHover] = useState('')
  const [probe, setProbe] = useState('')
  const [measure, pinMeasure] = useState('')
  const [pointer, track] = useState(null)
  const [draft, setDraft] = useState(null)
  const [copy, setCopy] = useState(null)
  const [rotation, rotate] = useState(0)
  const [problem, warn] = useState('')
  const [focus, setFocus] = useState('')
  const svg = useRef(),
    stage = useRef(),
    root = useRef(),
    drag = useRef(),
    slider = useRef(),
    keys = useRef()
  const part = active.find((p) => p.id === selected)
  const measuring = tool === 'probe'
  const ghost = draft?.part
  const leading = draft?.first ?? anchor
  const error = draft?.error || problem
  const read = power.readings[part?.id]
  function clear() {
    select('')
    setAnchor('')
    setHover('')
    track(null)
    setDraft(null)
    pinMeasure('')
    setProbe('')
    setFocus('')
    warn('')
    setCopy(null)
    rotate(0)
    setTool('wire')
    slider.current = null
  }
  function choose(kind, options = null) {
    clear()
    setTool(kind)
    setCopy(options)
  }
  function pick(p) {
    clear()
    select(p.id)
    if (p.kind === 'switch') modify(p, { value: 1 - p.value })
  }
  function modify(p, patch, mode) {
    if (mode === 'end') {
      slider.current = null
      return
    }
    const next = { ...p, ...patch }
    const err = validatePart(
      parts.filter((q) => q.id !== p.id),
      next,
    )
    if (err) {
      warn(err)
      return
    }
    warn('')
    const join = mode === 'slider' && slider.current === p.id
    slider.current = mode === 'slider' ? p.id : null
    commit(
      parts.map((q) => (q.id === p.id ? next : q)),
      join,
    )
  }
  function remove() {
    if (!part) return
    commit(parts.filter((p) => p.id !== part.id))
    clear()
  }
  function editHistory(redo) {
    clear()
    if (redo) bread.redo()
    else bread.undo()
  }
  function apply(existing, kind, pins, options = copy ?? {}) {
    const p = existing ?? newPart(parts, kind, pins, options)
    const err = validatePart(
      parts.filter((q) => q.id !== p.id),
      p,
    )
    if (err) {
      warn(err)
      return err
    }
    if (existing) modify(existing, { pins })
    else commit([...parts, p])
    clear()
    if (p.kind !== 'wire' || existing) select(p.id)
    setPage('')
    return ''
  }
  function load(next) {
    clear()
    commit(next)
    bread.discharge()
    setPage('')
    setView(home)
  }
  function cancel() {
    const d = drag.current
    if (d) {
      clearTimeout(d.timer)
      if (d.held) press(null)
    }
    drag.current = null
    clear()
  }
  function local(e) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current.getScreenCTM().inverse())
  }
  function locate(e, p, loose = false) {
    const box = stage.current.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
      return ''
    return near(p, loose ? 26 : 14) || ''
  }
  function zoomBy(factor, x = 0, y = 0) {
    setView((v) => {
      const z = Math.min(5, Math.max(0.5, v.z * factor))
      return { x: x - ((x - v.x) * z) / v.z, y: y - ((y - v.y) * z) / v.z, z }
    })
  }
  useLayoutEffect(() => {
    const r = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect
      if (width && height) resize(Math.min(width / 690, height / 692))
    })
    r.observe(svg.current)
    return () => r.disconnect()
  }, [])
  useEffect(() => {
    const el = stage.current
    const wheel = (e) => {
      e.preventDefault()
      const box = el.getBoundingClientRect()
      zoomBy(
        e.deltaY < 0 ? 1.13 : 1 / 1.13,
        e.clientX - box.x - box.width / 2,
        e.clientY - box.y - box.height / 2,
      )
      setHover('')
    }
    const key = (e) => keys.current(e)
    el.addEventListener('wheel', wheel, { passive: false })
    root.current.addEventListener('keydown', key)
    const host = root.current
    return () => {
      el.removeEventListener('wheel', wheel)
      host.removeEventListener('keydown', key)
      clearTimeout(drag.current?.timer)
      press(null)
    }
  }, [])
  keys.current = (e) => {
    if (page || e.target.closest('input,select,textarea,[contenteditable=true]')) return
    if (e.key === 'Escape') {
      cancel()
      return
    }
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        editHistory(e.shiftKey)
      }
      return
    }
    if (['Delete', 'Backspace'].includes(e.key) && part) {
      e.preventDefault()
      remove()
      return
    }
    if (e.key === 'r' && part && part.kind !== 'wire') modify(part, { pins: angled(part) })
    if (e.target !== stage.current) return
    if (directions[e.key]) {
      e.preventDefault()
      const [x, y] = directions[e.key]
      const h = socket[focus] ?? socket.A1
      if (h.header) {
        const i = sockets.indexOf(h)
        if (i >= 20 && y > 0) setFocus('T+' + (1 + Math.round((h.x - socket['T+1'].x) / 20)))
        else setFocus(sockets[Math.max(0, Math.min(39, i + x + 20 * y))].id)
      } else if (h.r === 0 && y < 0)
        setFocus(sockets[20 + Math.max(0, Math.min(19, Math.round((h.x - sockets[20].x) / 22)))].id)
      else
        setFocus(
          rows[Math.max(0, Math.min(rows.length - 1, h.r + y))] + Math.min(30, Math.max(1, h.col + x)),
        )
    }
    if ([' ', 'Enter'].includes(e.key)) {
      e.preventDefault()
      tap(focus || 'A1')
    }
  }
  function tap(id) {
    if (!id) return
    warn('')
    if (measuring) {
      if (!probe || measure) {
        setProbe(id)
        pinMeasure('')
      } else pinMeasure(id)
    } else if (tool === 'wire') {
      if (anchor === id) {
        setAnchor('')
        return
      }
      if (anchor) apply(null, 'wire', [anchor, id])
      else {
        select('')
        setAnchor(id)
      }
    } else if (!socket[id].header) apply(null, tool, footprint(tool, id, null, rotation))
    else warn('Place the part on the breadboard, then add a jumper.')
  }
  function down(e, paletteKind) {
    if (e.button !== 0 || !e.isPrimary || drag.current || e.target.closest('.bp-action')) return
    const p = local(e)
    const element = e.target.closest('[data-item]')
    const item = parts.find((q) => q.id === element?.dataset.item)
    const tip = e.target.closest('[data-end]')
    const id = e.target.closest('[data-hole]')?.dataset.hole ?? locate(e, p)
    let type = 'pan'
    if (paletteKind) type = 'palette'
    else if (measuring && id) type = 'probe'
    else if (anchor || tool !== 'wire') type = id ? 'place' : 'pan'
    else if (item) {
      if (tip && (selected === item.id || item.kind === 'wire')) type = 'lead'
      else type = 'part'
    } else if (id) type = 'place'
    warn('')
    const d = {
      type,
      point: p,
      id,
      kind: paletteKind,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      view,
      item,
      end: tip?.dataset.end,
    }
    if (type === 'part' && item.kind === 'button') {
      d.timer = setTimeout(() => {
        if (drag.current === d && !d.moved) {
          press(item.id)
          d.held = true
        }
      }, 110)
    }
    drag.current = d
    root.current.setPointerCapture(e.pointerId)
  }

  function preview(d, id, p) {
    const k = d.kind ?? tool
    let shape, first
    if (d.type === 'part' && d.item.kind === 'wire') return {}
    if (d.type === 'part') {
      shape = { ...d.item, pins: shifted(d.item, p.x - d.point.x, p.y - d.point.y) }
    } else if (d.type === 'lead') {
      const pins = [...d.item.pins]
      pins[+d.end] = id
      shape = { ...d.item, pins: id ? footprint(d.item.kind, pins[0], pins.at(-1)) : [] }
      first = d.end === '0' ? d.item.pins.at(-1) : d.item.pins[0]
    } else if (k === 'wire') {
      first = anchor || d.id
      if (first && id && id !== first) shape = newPart(parts, k, [first, id])
    } else if (components[k] && id) {
      const start = d.type === 'place' && d.moved ? d.id : id
      const end = start !== id ? id : null
      shape = newPart(parts, k, footprint(k, start, end, rotation), d.kind ? {} : (copy ?? {}))
    }
    if (!shape) return { first }
    const error = shape.pins.length
      ? validatePart(
          parts.filter((q) => q.id !== shape.id),
          shape,
        )
      : 'Use free holes in a straight line.'
    return { first, part: shape.pins.length ? shape : null, error }
  }
  function move(e) {
    const d = drag.current
    if (d && d.pointer !== e.pointerId) return
    if (!d && !stage.current.contains(e.target)) return
    const p = local(e)
    const id = locate(e, p, !!d)
    if (!d) {
      const item = e.target.closest('[data-item]')?.dataset.item
      setHover(item && !anchor && !measuring && tool === 'wire' ? '' : id)
      if (anchor || (tool !== 'wire' && !measuring)) {
        track(p)
        setDraft(preview({ type: 'hover' }, id, p))
      }
      return
    }
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return
    d.moved = true
    clearTimeout(d.timer)
    if (d.held) {
      press(null)
      d.held = false
    }
    if (d.type === 'pan') {
      setView({ ...view, x: d.view.x + e.clientX - d.x, y: d.view.y + e.clientY - d.y })
      return
    }
    const candidate = preview(d, id, p)
    setHover(id)
    track(p)
    setDraft({ ...candidate, dragging: true })
  }
  function up(e) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    drag.current = null
    clearTimeout(d.timer)
    if (d.held) press(null)
    const p = local(e)
    const id = locate(e, p, true)
    setDraft(null)
    setHover('')
    track(null)
    if (d.type === 'pan') {
      if (!d.moved) clear()
      return
    }
    if (d.type === 'probe') {
      tap(d.moved ? id : d.id)
      return
    }
    if (d.type === 'palette' && (!d.moved || d.kind === 'wire')) {
      choose(d.kind)
      if (d.moved && id && d.kind === 'wire') setAnchor(id)
      return
    }
    if (!d.moved) {
      if (d.type === 'place') tap(d.id)
      else if (d.type === 'lead') select(d.item.id)
      else {
        pick(d.item)
        if (d.item.kind === 'button' && !d.held) {
          press(d.item.id)
          setTimeout(() => press((last) => (last === d.item.id ? null : last)), 175)
        }
      }
      return
    }
    if (d.type === 'part' && d.item.kind === 'wire') {
      select(d.item.id)
      return
    }
    const proposal = preview(d, id, p)
    if (proposal.error) {
      warn(proposal.error)
      return
    }
    if (proposal.part) {
      const q = proposal.part
      apply(d.type === 'part' || d.type === 'lead' ? q : null, q.kind, q.pins, q)
    }
  }
  const probeValue = power.voltages[probe],
    refValue = power.voltages[measure]
  const delta = Number.isFinite(probeValue) && Number.isFinite(refValue) ? probeValue - refValue : null
  const warning = power.warnings[0]
  const message =
    error ||
    (ghost && draft.dragging
      ? components[ghost.kind].name + ' · ' + ghost.pins.map(endpointName).join(' → ')
      : measuring
        ? probe
          ? measure
            ? endpointName(probe) + ' − ' + endpointName(measure) + ' · ' + formatVoltage(delta)
            : endpointName(probe) + ' · ' + formatVoltage(probeValue) + ' · Tap a reference'
          : 'Tap any socket to read its voltage'
        : leading
          ? endpointName(leading) +
            ' → ' +
            (hover && hover !== leading ? endpointName(hover) : 'Choose another socket')
          : part
            ? part.pins.map(endpointName).join(' → ') + ' · ' + partLabel(part)
            : tool !== 'wire'
              ? components[tool].name + ' · Tap a hole or drag across two holes'
              : 'Tap two sockets to wire or pick a part below.')
  const reset = () => {
    clear()
    press(null)
  }
  return (
    <div
      ref={root}
      className="breadLab"
      onPointerMove={move}
      onPointerUp={up}
      onLostPointerCapture={(e) => {
        if (e.pointerId === drag.current?.pointer) cancel()
      }}
      onPointerCancel={cancel}
    >
      <div className="bbTop">
        <button
          className="bbBtn bbReturn"
          title="Return to sensors"
          aria-label="Return to sensors"
          onClick={onClose}
        >
          <ArrowLeft size={16} /> <span>Sensors</span>
        </button>
        <b>Breadboard</b>
        <span className="spacer" />
        <button className="bbBtn bbExamples" onClick={() => setPage('examples')}>
          <BookOpen size={16} />
          Examples
        </button>
        <Tool icon={CircleHelp} name="Breadboard guide" onClick={() => setPage('guide')} />
        <Tool
          name={expanded ? 'Show editor' : 'Expand breadboard'}
          icon={expanded ? Minimize : Maximize}
          onClick={() => expand(!expanded)}
        />
        <Tool name="Circuit tools" icon={Ellipsis} onClick={() => setPage('options')} />
      </div>
      <div
        className="bbStage"
        ref={stage}
        role="group"
        tabIndex={0}
        aria-label="Breadboard and Blue Pill. Use arrow keys and Enter to choose sockets."
        onPointerDown={(e) => down(e)}
        onPointerLeave={() => {
          if (!drag.current) {
            setHover('')
            track(null)
            setDraft(null)
          }
        }}
        onBlur={() => setFocus('')}
        onFocus={(e) => {
          if (e.target === stage.current && e.target.matches(':focus-visible')) setFocus('A1')
        }}
      >
        <svg
          ref={svg}
          viewBox="-15 -278 690 692"
          preserveAspectRatio="xMidYMid meet"
          width="100%"
          height="100%"
          style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.z})` }}
        >
          <BreadScene
            parts={active}
            anchor={leading}
            {...{ power, frame, selected, hover, focus, probe, ghost, pick, pointer, onReset }}
            scale={scale * view.z}
            dragging={draft?.dragging}
            invalid={draft?.error}
          />
        </svg>
      </div>
      <div className="bbFoot">
        <div className="bbGroup bbView">
          <Tool icon={Minus} name="Zoom out" disabled={view.z <= 0.5} onClick={() => zoomBy(0.8)} />
          <button className="bbScale" title="Fit breadboard" onClick={() => setView(home)}>
            {Math.round(view.z * 100)}%
          </button>
          <Tool icon={Plus} name="Zoom in" disabled={view.z >= 5} onClick={() => zoomBy(1.25)} />
          <Tool icon={Scan} name="Fit circuit" onClick={() => setView(home)} />
        </div>
        <span className="spacer" />
        <button
          className={'bbBtn bbProbe' + (measuring ? ' active' : '')}
          aria-pressed={measuring}
          title="Voltage probe"
          aria-label="Voltage probe"
          onClick={() => choose(measuring ? 'wire' : 'probe')}
        >
          <Crosshair size={16} />
          <span>Probe</span>
        </button>
        <div className="bbGroup">
          <Tool name="Undo" icon={Undo2} disabled={!bread.canUndo} onClick={() => editHistory(false)} />
          <Tool name="Redo" icon={Redo2} disabled={!bread.canRedo} onClick={() => editHistory(true)} />
        </div>
        <Tool name="Clear breadboard" icon={Trash2} disabled={!parts.length} onClick={() => load([])} />
      </div>
      <div className="bbDock">
        <div className={'bbStatus' + (error ? ' error' : '')}>
          {error || warning ? (
            <TriangleAlert size={15} />
          ) : measuring ? (
            <Crosshair size={15} />
          ) : (
            <MousePointer2 size={15} />
          )}
          <span title={message} role="status">
            {message}
          </span>
          {!measuring && !part && tool !== 'wire' && (
            <Tool icon={RotateCw} name="Rotate placement" onClick={() => rotate((rotation + 1) % 4)} />
          )}
          {error || measuring || anchor || tool !== 'wire' ? (
            <Tool name="Cancel" icon={X} onClick={reset} />
          ) : null}
          {warning && (
            <button className="bbFault" onClick={() => setPage('options')} title={warning}>
              {power.warnings.length} {power.warnings.length === 1 ? 'warning' : 'warnings'}
            </button>
          )}
          <button className="bbCount" title="Parts and connections" onClick={() => setPage('options')}>
            {parts.length} {parts.length === 1 ? 'part' : 'parts'}
            <ChevronRight size={14} />
          </button>
        </div>
        {part ? (
          <Inspector
            key={part.id}
            {...{ part, remove }}
            push={press}
            reading={read}
            change={(patch, mode) => modify(part, patch, mode)}
            rotate={() => modify(part, { pins: angled(part) })}
            copy={() => choose(part.kind, { ...part, value: part.kind === 'button' ? 0 : part.value })}
            back={reset}
            editPins={() => setPage('pins')}
          />
        ) : (
          <PartTray tool={tool} choose={choose} drag={down} />
        )}
      </div>
      {page && (
        <BreadDialog
          {...projects}
          {...{ page, setPage, project, bread, power, part, apply, load }}
          select={(p) => {
            clear()
            select(p.id)
          }}
          tool={measuring ? 'wire' : tool}
          clear={() => load([])}
          close={() => setPage('')}
        />
      )}
    </div>
  )
}
