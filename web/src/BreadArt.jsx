import React, { memo, useId } from 'react'
import './bread-art.css'

const series = (length) => Array.from({ length }, (_, i) => i)
const cols = series(30)
const rows = [90, 110, 130, 150, 170, 230, 250, 270, 290, 310]
const ink = '#232d69'
const blue = '#0d4695'
const sky = '#95d7f0'
const white = '#fffdf3'
const orange = '#ff7800'

// A complete row is one SVG instance. The two bevels and recessed spring
// contact stay vector-sharp when magnifying the board to place a wire.
function SocketRow({ id }) {
  return (
    <defs>
      <g id={id + '-hole'}>
        <rect x="-5.5" y="-5.5" width="11" height="11" rx="1.8" fill="var(--bm-well)" />
        <path d="M-5 5L5-5V4Q5 5 4 5Z" fill="var(--bm-plastic)" />
        <rect x="-3.65" y="-3.65" width="7.3" height="7.3" rx="1" fill="var(--bm-slot)" />
        <path d="M-2.2 1.8V-1.6Q-2.2-2.2-1.6-2.2H2" fill="none" stroke="#15264b" strokeWidth="1.2" />
        <path d="M-1.8 2H1.8" stroke="#93b3cc" strokeWidth="1.1" />
      </g>
      <g id={id}>
        {cols.map((i) => (
          <use key={i} href={'#' + id + '-hole'} x={40 + 20 * i} />
        ))}
      </g>
      <g id={id + '-columns'}>
        {cols.map((i) => (
          <text
            key={i}
            className={i === 0 || i % 5 === 4 ? 'bread-major' : 'bread-index'}
            x={40 + 20 * i}
            y="3.5"
          >
            {i + 1}
          </text>
        ))}
      </g>
    </defs>
  )
}

function Rails({ y, href }) {
  return (
    <g transform={`translate(0 ${y})`}>
      <rect x="30" y="-8" width="600" height="16" rx="5" fill="var(--bm-hot-strip)" />
      <rect x="30" y="12" width="600" height="16" rx="5" fill="var(--bm-cold-strip)" />
      <g strokeWidth="2.35" strokeLinecap="round" fill="none">
        <path d="M31-11.5H629M12.5 0H22.5M17.5-5V5M637.5 0H647.5M642.5-5V5" stroke="var(--bm-hot)" />
        <path d="M31 31.5H629M12.5 20H22.5M637.5 20H647.5" stroke="var(--bm-cold)" />
      </g>
      <use href={href} />
      <use href={href} y="20" />
    </g>
  )
}

function Channel() {
  return (
    <g transform="translate(0 200)">
      <rect x="10" y="-14" width="640" height="29" rx="4" fill="var(--bm-plastic)" />
      <rect x="10" y="-15" width="640" height="28" rx="4" fill="var(--bm-edge)" />
      <rect x="12" y="-11" width="636" height="23" rx="2.5" fill="var(--bm-panel)" />
      <path d="M14-10H646M14 9H646" stroke="var(--bm-edge)" strokeWidth="1.3" />
      {[30, 130, 230, 330, 430, 530, 630].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path d="M-6-14H6L4-6V6L6 12H-6L-4 6V-6Z" fill="var(--bm-edge)" />
          <path d="M-6-15H4L2-7V6L4 13H-6L-4 6V-7Z" fill="var(--bm-case)" />
          <path d="M-4-10V8" stroke="var(--bm-plastic)" strokeWidth="1.5" />
        </g>
      ))}
    </g>
  )
}

export const BreadMat = memo(function BreadMat() {
  const id = 'bread-' + useId()
  const href = '#' + id
  return (
    <g className="bread-mat" aria-hidden="true" stroke="none">
      <SocketRow id={id} />
      <rect x="1" y="2" width="658" height="397" rx="11" fill={ink} stroke={ink} strokeWidth="2" />
      <rect
        x="1.5"
        y="1.5"
        width="656"
        height="395"
        rx="10"
        fill="var(--bm-edge)"
        stroke={ink}
        strokeWidth="2.5"
      />
      <rect x="2.5" y="2.5" width="653" height="391" rx="9" fill="var(--bm-case)" />
      <path d="M5 382V13Q5 5 13 5H644" stroke="var(--bm-plastic)" fill="none" strokeWidth="3" />
      <path d="M5 62H654M5 337H654" stroke="var(--bm-edge)" strokeWidth="2.5" />
      <path d="M5 63.5H654M5 338.5H654" stroke="var(--bm-plastic)" strokeWidth="2" />
      <Rails href={href} y={25} />
      <Rails href={href} y={355} />
      <Channel />
      {[72, 328].map((y) => (
        <use key={y} href={href + '-columns'} y={y} />
      ))}
      {[90, 230].map((y) => (
        <g key={y} transform={`translate(0 ${y})`}>
          {cols.map((i) => (
            <rect
              key={i}
              x={32 + 20 * i}
              y="-8"
              width="16"
              height="96"
              rx="4"
              fill="var(--bm-panel)"
              opacity=".67"
            />
          ))}
        </g>
      ))}
      {rows.map((y, i) => (
        <g key={y} transform={`translate(0 ${y})`}>
          <use href={href} />
          {[17.5, 642.5].map((x) => (
            <text className="bread-major" key={x} x={x} y="4">
              {'ABCDEFGHIJ'[i]}
            </text>
          ))}
        </g>
      ))}
      {[0, 1].map((side) => (
        <g key={side} transform={side ? 'translate(660 0) scale(-1 1)' : undefined}>
          {[103, 157, 243, 297].map((y) => (
            <path key={y} transform={`translate(0 ${y})`} d="M0-3H4L7-5H9V5H7L4 3H0Z" fill={ink} />
          ))}
        </g>
      ))}
    </g>
  )
})

const bandColors = [
  '#191c2d',
  '#854323',
  '#e62a28',
  '#ff7300',
  '#ffda1b',
  '#189653',
  '#125ec7',
  '#903db3',
  '#808da0',
  '#fff',
]
const gold = '#c89021'
const fractions = { '-1': gold, '-2': '#aab9ca', '-3': '#e771a7' }

function bands(value) {
  if (!value) return [bandColors[0]]
  // Two significant figures and a gold tolerance band for standard values.
  // Use three figures and a brown band when the extra digit is meaningful.
  const digits = Number(value.toPrecision(2)) === value ? 2 : 3
  const rounded = Number(value.toPrecision(digits))
  const exponent = Math.floor(Math.log10(rounded)) - digits + 1
  const code = String(Math.round(rounded / 10 ** exponent))
  return [
    ...Array.from(code, (d) => bandColors[d]),
    exponent < 0 ? fractions[exponent] : bandColors[exponent],
    digits === 2 ? gold : bandColors[1],
  ]
}

function Resistor({ value }) {
  const colors = bands(value)
  const stripes =
    colors.length === 1 ? [0] : colors.length === 4 ? [-17.5, -8.5, 0, 16.5] : [-18, -10, -2, 6, 16.5]
  const body =
    'M-25-3Q-25-8-20-8H-16L-12-6.3H12L16-8H20Q25-8 25-3V3Q25 8 20 8H16L12 6.3H-12L-16 8H-20Q-25 8-25 3Z'
  return (
    <g>
      <path d={body} fill={ink} transform="translate(1 1.8)" />
      <path d={body} fill="#f2d69f" />
      <path d="M-23 3H23L21 7H16L12 6H-12L-16 7H-21Z" fill="#d2a267" />
      {stripes.map((x, i) => {
        const h = Math.abs(x) > 14 ? 7.8 : 6.2
        const w = colors.length === 5 ? 4.3 : 5.3
        return <rect key={i} x={x - w / 2} y={-h} width={w} height={2 * h} fill={colors[i]} />
      })}
      <path d="M-21-4H-16M-12-3H10M15-4H20" fill="none" stroke="#fff" opacity=".48" strokeWidth="1.7" />
      <path d={body} fill="none" stroke={ink} strokeWidth="1.9" />
    </g>
  )
}

function Diode() {
  return (
    <g>
      <rect x="-16" y="-6" width="34" height="15" rx="3.5" fill={ink} />
      <rect x="-17" y="-8" width="34" height="15" rx="3.2" fill="#273966" stroke={ink} strokeWidth="2" />
      <path d="M-15 3H15V6H-15Z" fill="#14204b" />
      <path d="M9-7H14V6H9Z" fill={white} />
      <path d="M-14-5H13" stroke={sky} opacity=".7" strokeWidth="1.6" />
      <path d="M-12 0H4M0-3.5V3.5" fill="none" stroke={white} strokeWidth="1.4" />
      <path d="M-7-3.8L0 0L-7 3.8Z" fill={white} />
    </g>
  )
}

function Capacitor({ value }) {
  // Use the nearest practical SI prefix on the can so small values stay legible.
  const [factor, unit] = value < 1 ? [1000, 'nF'] : value >= 1e4 ? [0.001, 'mF'] : [1, 'µF']
  const label = String(Number((value * factor).toPrecision(3)))
  return (
    <g>
      <circle cx=".8" cy="1.5" r="15" fill={ink} />
      <circle cy="-1" r="14.8" fill={blue} stroke={ink} strokeWidth="1.8" />
      <g transform="translate(0 -1)">
        <path d="M7.3-11.8A14 14 0 0 1 7.3 11.8L5.5 8A10 10 0 0 0 5.5-8Z" fill={white} />
        <path d="M9 0H13" stroke={ink} strokeWidth="1.6" />
        <path d="M-13 0H-8.5M-10.75-2.25V2.25" stroke={white} strokeWidth="1.45" />
        <circle r="8.6" fill="#648dba" stroke={ink} strokeWidth="1.2" />
        <circle cy="-.7" r="8" fill="#d8eaf5" />
        <path d="M-6-4A7.2 7.2 0 0 1 4-6" fill="none" stroke="#fff" strokeWidth="1.3" />
        <path d="M-3.5-7L0-4.5L3.5-7" fill="none" stroke="#829fc3" strokeWidth=".8" />
        <text y=".4" fontSize={Math.min(7.5, 22 / label.length)} fill={ink}>
          {label}
        </text>
        <text y="5.2" fontSize="5.3" fill={ink}>
          {unit}
        </text>
      </g>
    </g>
  )
}

const lenses = {
  red: ['#9e2d38', '#d34e35', '#ff471f', '#ff9821'],
  green: ['#135c49', '#219467', '#10d076', '#80ff97'],
  blue: ['#123e89', '#146cc1', '#1782ff', '#84daff'],
  yellow: ['#aa5c17', '#d58d22', '#ffbd0a', '#ffef66'],
  white: ['#8ca9c6', '#c3d6e5', '#fff', '#b3e4ff'],
}

function Led({ color, brightness }) {
  const [rim, off, on, center] = lenses[color] ?? lenses.red
  const level = Math.sqrt(brightness / 100)
  const lens = 'M10-9A13.45 13.45 0 1 0 10 9Z'
  return (
    <g>
      <g opacity={level} pointerEvents="none">
        {[-150, -120, -90, -60, -30, 30, 60, 90, 120, 150].map((deg, i) => (
          <path
            key={deg}
            transform={`rotate(${deg})`}
            d={i % 2 ? 'M17 0H22' : 'M17 0H20'}
            fill="none"
            stroke={color === 'white' ? '#59a9e3' : on}
            strokeWidth="2.35"
          />
        ))}
      </g>
      <path d={lens} transform="translate(1 2)" fill={ink} />
      <path d={lens} fill={rim} stroke={ink} strokeWidth="1.9" />
      <circle cx="-1" cy="-.5" r="10.5" fill={off} stroke={ink} strokeWidth="1.1" />
      <path
        d="M-11 0H-6L-3-3M8 0H4L1-3H-2L2 4H7"
        fill="none"
        stroke={ink}
        strokeWidth="1.85"
        opacity=".72"
      />
      <g opacity={level}>
        <circle cx="-1" cy="-.5" r="10.6" fill={on} />
        <circle cx="-1" cy="-.5" r="7.5" fill={center} />
        <path d="M-1-8L1-2L6 0L1 2L-1 7L-3 2L-8 0L-3-2Z" fill="white" />
      </g>
      <path d="M-8-2Q-8-7-3-8" stroke="#fff" strokeWidth="2.1" opacity=".84" fill="none" />
      <path d="M9-5V5" stroke={white} strokeWidth="1.4" />
    </g>
  )
}

function Photoresistor({ value }) {
  return (
    <g>
      <circle cy="1.4" cx=".8" r="14.4" fill={ink} />
      <circle cy="-.6" r="14.1" fill={white} stroke={ink} strokeWidth="1.9" />
      <g transform="translate(0 -.6)">
        <circle r="12" fill="#bb4b26" />
        <circle r="12" fill="#ff8903" opacity={0.3 + value * 0.007} />
        <path
          d="M-11 0H-8V-6A2 2 0 0 1-4-6V6A2 2 0 0 0 0 6V-6A2 2 0 0 1 4-6V6A2 2 0 0 0 8 6V0H11"
          stroke={white}
          strokeWidth="1.95"
          fill="none"
        />
        {[-10.8, 10.8].map((x) => (
          <circle key={x} cx={x} r="1.9" fill={ink} stroke={white} strokeWidth=".65" />
        ))}
      </g>
    </g>
  )
}

function SlideSwitch({ value }) {
  return (
    <g>
      <rect x="-20" y="-8" width="42" height="20" rx="3.6" fill={ink} />
      <rect
        x="-21"
        y="-10"
        width="42"
        height="19.8"
        rx="3"
        fill="#b5d8eb"
        stroke={ink}
        strokeWidth="2"
      />
      <path d="M-17-7.9H17" stroke="white" strokeWidth="1.7" />
      <rect x="-16" y="-6.9" width="32" height="14" rx="2.4" fill={ink} />
      {[-18.4, 18.4].map((x) => (
        <circle key={x} cx={x} r="1.25" fill={blue} />
      ))}
      {value ? (
        <path d="M-8-3.1V3.1" stroke="#88efbc" strokeWidth="2.8" />
      ) : (
        <circle cx="8" r="3.1" fill="none" stroke={white} strokeWidth="1.5" />
      )}
      <g transform={`translate(${value ? 8 : -8} 0)`}>
        <rect
          x="-7"
          y="-7.4"
          width="14"
          height="15"
          rx="2.4"
          fill="#b9471b"
          stroke={ink}
          strokeWidth="1.5"
        />
        <rect x="-6.6" y="-7.9" width="13.2" height="13" rx="2.1" fill={orange} />
        <path d="M-3.3-5V2M0-5V2M3.3-5V2" stroke="#ffd199" strokeWidth="1.6" />
      </g>
    </g>
  )
}

function Button({ value }) {
  return (
    <g>
      <rect x="-13.2" y="-12.5" width="27.8" height="27.6" rx="3.7" fill={ink} />
      <rect
        x="-13.8"
        y="-14"
        width="27.6"
        height="27"
        rx="3.6"
        fill="#d9eff6"
        stroke={ink}
        strokeWidth="2"
      />
      <path d="M-12 8V-10Q-12-12-10-12H9" stroke={white} strokeWidth="1.7" fill="none" />
      {series(4).map((n) => (
        <circle key={n} transform={`rotate(${n * 90})`} cx="9.4" cy="9.3" r="1.8" fill={ink} />
      ))}
      <circle r="9.8" fill={ink} />
      <circle
        cy={value ? 0.6 : -2.4}
        r={value ? 7.6 : 8.9}
        fill={value ? '#df5022' : orange}
        stroke={ink}
        strokeWidth="1.65"
      />
      {value ? (
        <circle r="5.6" fill="none" stroke="#ffd394" strokeWidth="1.5" />
      ) : (
        <path d="M-5-5Q-4-8 0-8" fill="none" stroke={white} strokeWidth="1.9" />
      )}
    </g>
  )
}

function Pot({ value }) {
  return (
    <g>
      <rect x="-20" y="-16" width="42" height="36" rx="5" fill={ink} />
      <rect x="-21" y="-18.5" width="42" height="36" rx="4" fill={blue} stroke={ink} strokeWidth="2" />
      <path d="M-19 12V-14Q-19-16-17-16H17" stroke={sky} fill="none" strokeWidth="1.3" />
      <circle r="16.5" fill={ink} stroke={white} strokeWidth="1.1" />
      {series(19).map((n) => (
        <path
          key={n}
          transform={`rotate(${n * 15 - 135})`}
          d={n % 3 ? 'M0-15v1.2' : 'M0-15v3'}
          stroke={n % 3 ? sky : white}
          strokeWidth="1.4"
        />
      ))}
      <circle r="10.8" fill="#305b9c" stroke="#6ea6d4" />
      <circle r="9.4" fill={ink} />
      <path d="M0-5V-14" stroke={orange} strokeWidth="3.5" transform={`rotate(${value * 2.7 - 135})`} />
      <path d="M-2 15L0 12L2 15Z" fill={orange} />
    </g>
  )
}

// All dimensions are local to the pair of endpoints. Extending a component
// stretches its metal legs, never the printed markings or the housing.
const parts = {
  resistor: [Resistor, 80, 52, 330],
  diode: [Diode, 60, 36, 0],
  capacitor: [Capacitor, 40, 31, 10],
  led: [Led, 40, 29, 0],
  ldr: [Photoresistor, 40, 30, 50],
  switch: [SlideSwitch, 60, 44, 0],
  button: [Button, 40, 30, 0],
  pot: [Pot, 80, 44, 50],
}

export const PartArt = memo(function PartArt({ kind, value, color = 'red', brightness = 0, span }) {
  if (!parts[kind]) return null
  const [Body, length, size, initial] = parts[kind]
  const distance = Math.max(1, Number(span) || length)
  const sx = Math.min(1, Math.max(0.1, (distance - 5) / size))
  const sy = ['resistor', 'diode', 'switch'].includes(kind) ? Math.max(0.65, sx) : sx
  const pins = kind === 'pot' ? [0, distance / 2, distance] : [0, distance]
  const numeric = Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : initial
  return (
    <g className="bread-part" aria-hidden="true" stroke="none">
      <path d={`M0 0H${distance}`} stroke={ink} strokeWidth="5.1" />
      <path d={`M0-.3H${distance}`} stroke="#bce3f6" strokeWidth="2.7" />
      <g transform={`translate(${distance / 2} 0) scale(${sx} ${sy})`}>
        <Body value={numeric} color={color} brightness={Math.max(0, Math.min(100, brightness))} />
      </g>
      {pins.map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <circle r="3.55" fill={ink} />
          <circle r="2.2" fill={x === distance / 2 ? orange : sky} />
          <path d="M-.95-.8L.4-.95" stroke="white" strokeWidth="1.2" />
        </g>
      ))}
    </g>
  )
})
