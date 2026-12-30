import React, { memo } from 'react'
import BluePill from './BluePill'
import { BreadMat, PartArt } from './BreadArt'
import {
  boardX,
  boardY,
  components,
  endpointName,
  holes,
  palette,
  partLabel,
  ports,
  socket,
  sockets,
} from './breadboard.js'

export function formatVoltage(value) {
  if (!Number.isFinite(value)) return 'Floating'
  return (Math.abs(value) < 0.0005 ? 0 : value).toFixed(3) + ' V'
}
export function formatCurrent(value) {
  const n = Math.abs(value ?? 0)
  return n >= 1
    ? n.toFixed(2) + ' A'
    : n > 0.0000005 && n < 0.0001
      ? (n * 1e6).toFixed(1) + ' µA'
      : (n * 1000).toFixed(2) + ' mA'
}

export function Sample({ kind, part }) {
  const spec = components[kind]
  const span = (spec.span ?? 3) * 20
  return (
    <svg className="bbSample" viewBox={`-6 -26 ${span + 12} 52`} aria-hidden="true">
      {kind === 'wire' ? (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M5 10V-3Q5-14 16-14H44Q55-14 55-3V10"
            stroke={palette[part?.color] ?? '#1767c8'}
            strokeWidth="7"
          />
          <path d="M5 7v9M55 7v9" stroke="#262f64" strokeWidth="9" />
        </g>
      ) : (
        <PartArt
          kind={kind}
          value={part?.value ?? spec.value}
          span={span}
          color={part?.color ?? spec.color}
          brightness={70}
        />
      )}
    </svg>
  )
}

function rounded(points) {
  const pts = points.filter(([x, y], i) => !i || x !== points[i - 1][0] || y !== points[i - 1][1])
  let d = 'M' + pts[0].join(' ')
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i]
    const before = pts[i - 1],
      after = pts[i + 1]
    const r = Math.min(
      9,
      Math.hypot(x - before[0], y - before[1]) / 2,
      Math.hypot(x - after[0], y - after[1]) / 2,
    )
    d += `L${x + Math.sign(before[0] - x) * r} ${y + Math.sign(before[1] - y) * r}Q${x} ${y} ${x + Math.sign(after[0] - x) * r} ${y + Math.sign(after[1] - y) * r}`
  }
  return d + 'L' + pts.at(-1).join(' ')
}

// Keep the Blue Pill clear by taking upper-header wires around either end.
function jumper(a, b, index) {
  if (b.header && !a.header) return jumper(b, a, index)
  const { x, y } = a,
    lane = index % 5
  const p = [[x, y]]
  if (a.header && !b.header) {
    let exit = x
    if (a.top) {
      const high = boardY - 12 - lane * 7
      exit = x < 330 ? boardX - 32 - lane * 8 : boardX + 504 + lane * 8
      p.push([x, high], [exit, high])
    }
    const turn = -10 - lane * 7
    p.push([exit, turn], [b.x, turn])
  } else if (a.header && b.header) {
    const high = boardY - 18 - lane * 6,
      low = -12 - lane * 6
    p.push([x, a.top ? high : low])
    if (a.top !== b.top) {
      const exit = x < 330 ? boardX - 29 - lane * 7 : boardX + 504 + lane * 7
      p.push([exit, a.top ? high : low], [exit, b.top ? high : low])
    }
    p.push([b.x, b.top ? high : low])
  } else if (y !== b.y && x !== b.x) {
    const mid = y + (b.y - y) * 0.5
    p.push([x, mid], [b.x, mid])
  }
  p.push([b.x, b.y])
  return rounded(p)
}

export function Drawing({ p, index = 0, reading, selected, preview = false, onPick }) {
  const a = socket[p.pins[0]],
    b = socket[p.pins.at(-1)]
  if (!a || !b || a === b) return null
  const span = Math.hypot(b.x - a.x, b.y - a.y)
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
  const wire = p.kind === 'wire'
  const path = wire ? jumper(a, b, index) : null
  const status = p.kind === 'led' ? ' · ' + (reading?.brightness ?? 0) + '%' : ''
  const label =
    p.id + ' · ' + components[p.kind].name + ' · ' + p.pins.map(endpointName).join(' to ') + status
  return (
    <g
      className={
        'bbItem' + (selected ? ' picked' : '') + (wire ? ' jumper' : '') + (preview ? ' preview' : '')
      }
      data-item={preview ? null : p.id}
      data-kind={p.kind}
      data-brightness={reading?.brightness}
      role={preview ? undefined : 'button'}
      aria-label={label}
      onKeyDown={(e) => {
        if (['Enter', ' '].includes(e.key)) {
          e.preventDefault()
          onPick?.(p)
        }
      }}
      tabIndex={preview ? undefined : 0}
    >
      <title>
        {label}
        {wire ? '' : ' · ' + partLabel(p)}
      </title>
      {wire ? (
        <g fill="none" strokeLinecap="round">
          <path className="bbOutline" d={path} strokeWidth="11" />
          <path d={path} stroke="#0f205754" strokeWidth="7.7" transform="translate(0 1.5)" />
          <path d={path} stroke={palette[p.color] ?? palette.blue} strokeWidth="6.5" />
          <path d={path} stroke="white" opacity=".34" strokeWidth="1.25" transform="translate(-1 -1)" />
          <path
            d={path}
            stroke="transparent"
            strokeWidth="12"
            pointerEvents={preview ? 'none' : 'stroke'}
          />
        </g>
      ) : (
        <g transform={`translate(${a.x} ${a.y}) rotate(${deg})`}>
          <rect
            x="-7"
            y="-15"
            width={span + 14}
            height="30"
            fill="transparent"
            className="bbOutline"
            rx="8"
            strokeWidth="2"
            strokeDasharray="5 4"
          />
          <PartArt {...p} span={span} brightness={reading?.brightness ?? 0} />
        </g>
      )}
      {p.pins.map((id, i) => {
        const h = socket[id]
        const middle = p.kind === 'pot' && i === 1
        return (
          <g key={i} transform={`translate(${h.x} ${h.y})`}>
            {wire && (
              <>
                <circle
                  r="6"
                  fill={palette[p.color] ?? palette.blue}
                  stroke="#172454"
                  strokeWidth="1.7"
                />
                <circle r="2" fill="#fffdf3" />
              </>
            )}
            {selected && !middle && <circle r="7" stroke="white" strokeWidth="1.7" fill="#ff851b" />}
            {selected && components[p.kind].labels && (
              <g
                transform={Math.abs(a.x - b.x) < 1 ? 'translate(-16 0)' : 'translate(0 -23)'}
                pointerEvents="none"
              >
                <circle r="9" fill="#19265b" stroke="white" />
                <text fill="white" textAnchor="middle" y="4" style={{ font: '700 12px var(--mono)' }}>
                  {components[p.kind].labels[i]}
                </text>
              </g>
            )}
            {!middle && <circle data-end={i} data-lug={id} r={wire ? 8 : 7} fill="transparent" />}
          </g>
        )
      })}
    </g>
  )
}

const HitTargets = memo(function HitTargets() {
  return (
    <g fill="transparent" className="bbSockets">
      {holes.map((h) => (
        <circle key={h.id} data-hole={h.id} cx={h.x} cy={h.y} r="10" />
      ))}
      {ports.map((h) => (
        <rect
          key={h.id}
          data-hole={h.id}
          x={h.x - 11}
          y={h.y - (h.top ? 10 : 25)}
          width="22"
          height="35"
        />
      ))}
    </g>
  )
})

function FocusNet({ power, id }) {
  const h = socket[id]
  if (!h) return null
  const target = power.connected[h.node] ?? h.node
  return (
    <g pointerEvents="none" fill="#04b4ab42" stroke="#038878" strokeWidth="1.8">
      {sockets
        .filter((p) => (power.connected[p.node] ?? p.node) === target)
        .map((p) => (
          <circle key={p.id} r={p.header ? 9 : 7} cx={p.x} cy={p.y} />
        ))}
    </g>
  )
}
const Chip = memo(BluePill)
export function BreadScene({
  parts,
  power,
  frame,
  selected,
  hover,
  anchor,
  probe,
  ghost,
  dragging,
  pick,
  onReset,
  scale,
  pointer,
  invalid,
  focus,
}) {
  const h = socket[hover || focus]
  const a = socket[anchor]
  const target = socket[probe]
  const text = h ? endpointName(h.id) + ' · ' + formatVoltage(power.voltages[h.id]) : ''
  const width = text.length * 7.5 + 17
  return (
    <>
      <BreadMat />
      <g transform={`translate(${boardX} ${boardY})`}>
        <Chip led={frame?.pins?.PC13 === 0} power onReset={onReset} />
      </g>
      <HitTargets />
      <FocusNet power={power} id={h?.id || anchor || probe} />
      {[...parts.filter((p) => p.kind === 'wire'), ...parts.filter((p) => p.kind !== 'wire')].map(
        (p, i) => (
          <Drawing
            key={p.id}
            p={p}
            index={i}
            selected={selected === p.id}
            reading={power.readings[p.id]}
            onPick={pick}
          />
        ),
      )}
      {anchor && a && !ghost && pointer && (
        <path
          d={`M${a.x} ${a.y}L${pointer.x} ${pointer.y}`}
          fill="none"
          stroke="#f97708"
          strokeWidth="4"
          strokeDasharray="7 6"
          pointerEvents="none"
        />
      )}
      {ghost && (
        <g pointerEvents="none" opacity={invalid ? 0.34 : 0.86}>
          <Drawing p={ghost} index={parts.filter((p) => p.kind === 'wire').length} preview />
        </g>
      )}
      <g pointerEvents="none">
        {[target, a, h].map(
          (p, i) =>
            p && (
              <circle
                key={i}
                cx={p.x}
                cy={p.y}
                r={i === 2 ? 9 : 10}
                fill={invalid && i === 2 ? '#ee432280' : '#ff851b66'}
                stroke={invalid && i === 2 ? '#c23621' : '#f07305'}
                strokeWidth="2.6"
              />
            ),
        )}
        {h && !dragging && (
          <g
            transform={`translate(${h.x} ${h.y}) scale(${1 / scale}) translate(${h.x < 130 ? width / 3 : h.x > 530 ? -width / 3 : 0} ${h.top ? 34 : -32})`}
          >
            <rect
              x={-width / 2}
              y="-12"
              width={width}
              height="24"
              rx="6"
              fill="#18285d"
              stroke="#e0f6ff"
            />
            <text y="4" fill="white" textAnchor="middle" style={{ font: '600 12px var(--mono)' }}>
              {text}
            </text>
          </g>
        )}
      </g>
    </>
  )
}
