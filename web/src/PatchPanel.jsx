import React from 'react'
import { Wire, Plug } from './Parts'
import { routeWire } from './routes'
import { rectangle } from './layout'

const title = (p) => (p.kind ? p.name + ' ' + p.label : p.name)
const origin = (p) => (p.kind ? p.key : p.id)
export function PinTargets({ targets, selected, hover, terminals, choose }) {
  const connected = new Set(terminals.map((t) => t.id))
  return targets.map((p) => {
    const key = origin(p),
      active = key === selected,
      over = key === hover
    const linked = p.kind ? !!p.id : connected.has(p.id)
    const error = p.id && p.error
    const r = p.kind ? (p.kind === 'mcp3008' ? 5.3 : 7.6) * p.scale : 8.5
    const description = p.kind ? (linked ? ' to ' + p.pin : ' open') : ''
    return (
      <g
        key={key}
        role="button"
        className={
          'socket' + (linked ? ' linked' : '') + (error ? ' fault' : '') + (active || over ? ' lit' : '')
        }
        tabIndex={0}
        aria-label={title(p) + description}
        aria-pressed={active}
        data-socket={key}
        transform={`translate(${p.x} ${p.y})`}
        onClick={(e) => {
          if (e.detail === 0) choose(key)
        }}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault()
            choose(key)
          }
        }}
      >
        <title>{title(p) + description + (error ? ' · ' + p.error : '')}</title>
        {(active || over) && <circle className="halo" r={r + 4} />}
        <circle className="rim" r={r} />
        <circle className="contact" r={r * 0.49} />
        {p.kind === 'led' && (
          <text
            className="ledTerminal"
            x={p.label === 'A' ? -13 : 13}
            y="4"
            textAnchor={p.label === 'A' ? 'end' : 'start'}
          >
            {p.label}
          </text>
        )}
        {p.kind && p.kind !== 'led' ? (
          <rect
            x={-16 * p.scale}
            y={-1.28 * r}
            width={62 * p.scale}
            height={r * 2.56}
            fill="transparent"
          />
        ) : p.kind ? (
          <circle r={r + 5} fill="transparent" />
        ) : (
          <rect
            x={p.side === 'right' ? -25 : -11}
            y={p.side === 'bottom' ? -25 : -11}
            width={p.side === 'right' || p.side === 'left' ? 36 : 22}
            height={p.side === 'top' || p.side === 'bottom' ? 36 : 22}
            fill="transparent"
          />
        )}
      </g>
    )
  })
}

export function PatchWires({ layout, terminals, manual, wireColors, selected, remove }) {
  const { board, items, boardPins } = layout
  const boxes = items.map((item) => rectangle({ ...item, box: item.body }))
  const links = terminals.map((t, i) => {
    const start = boardPins.find((p) => p.id === t.id)
    if (!start) return null
    const d = routeWire(start, t, board, i, boxes)
    const color = t.error
      ? ['var(--red)', 'var(--red-soft)']
      : (wireColors[t.label] ?? wireColors[t.pad] ?? wireColors.MOSI)
    const name = title(t) + ' to ' + start.name
    return (
      <g
        key={t.key}
        className={'patchWire' + (selected === t.key || selected === t.id ? ' selected' : '')}
        data-wire={t.key}
      >
        <path className="cableGlow" d={d} fill="none" strokeWidth="10" />
        <Wire d={d} name={name} color={color} />
        {manual && (
          <path
            className="cutWire"
            d={d}
            fill="none"
            stroke="transparent"
            strokeWidth="11"
            aria-label={'Disconnect ' + name}
            role="button"
            tabIndex={0}
            onClick={() => remove(t)}
            onKeyDown={(e) => {
              if (['Enter', ' ', 'Delete', 'Backspace'].includes(e.key)) {
                e.preventDefault()
                remove(t)
              }
            }}
          >
            <title>{'Disconnect ' + name}</title>
          </path>
        )}
      </g>
    )
  })
  return (
    <>
      {links}
      {!manual &&
        boardPins
          .filter((p) => terminals.some((t) => t.id === p.id))
          .map((p) => (
            <g
              key={p.id}
              transform={`translate(${p.x} ${p.y}) rotate(${{ top: -90, bottom: 90, left: 180, right: 0 }[p.side]})`}
            >
              <Plug x={0} y={0} />
            </g>
          ))}
    </>
  )
}

export function Lead({ from, to, cursor }) {
  if (!from || !(to || cursor)) return null
  const end = to || cursor
  const d = `M${from.x} ${from.y} L${end.x} ${end.y}`
  return (
    <g fill="none" strokeLinecap="round" pointerEvents="none">
      <path d={d} stroke="var(--paper)" strokeWidth={6} />
      <path d={d} stroke="var(--accent-line)" strokeWidth={3.5} strokeDasharray="8 7" />
      <circle cx={end.x} cy={end.y} r="5" stroke="var(--paper)" strokeWidth={2} fill="var(--accent)" />
    </g>
  )
}

// Keep pin names readable regardless of canvas zoom. Position the badge
// inside the board so it never covers the next pin in the header.
export function PinName({ p, scale }) {
  const name = p.kind ? p.label : p.name
  const dx = p.side === 'right' ? -1 : p.side === 'left' ? 1 : 0
  const dy = p.side === 'bottom' ? -1 : p.side === 'top' ? 1 : 0
  const w = Math.max(32, name.length * 8 + 14)
  const x = p.x + dx * (12 + (w / 2 + 6) / scale)
  const y = p.y + dy * (12 + 19 / scale)
  return (
    <g transform={`translate(${x} ${y}) scale(${1 / scale})`} pointerEvents="none" aria-hidden="true">
      <rect
        x={-w / 2}
        y="-12"
        width={w}
        height="24"
        rx="6"
        fill="#19275a"
        stroke="#fff"
        strokeWidth="1.3"
      />
      <text textAnchor="middle" y="4.3" fill="white" style={{ font: '650 13px var(--mono)' }}>
        {name}
      </text>
    </g>
  )
}
