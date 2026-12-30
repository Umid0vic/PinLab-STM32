import React from 'react'
import { contacts, headers } from './wiring'

const series = (n) => Array.from({ length: n }, (_, i) => i)
export function Materials() {
  return (
    <defs>
      <pattern id="circuitRaster" width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r=".88" fill="#0d4695" />
        <circle cx="3.5" cy="3.5" r=".88" fill="#0d4695" />
      </pattern>
      <pattern id="lampRaster" width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="1" fill="#ff7800" />
      </pattern>
    </defs>
  )
}

export function Wire({ d, color, name }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
      <title>{name}</title>
      <path d={d} stroke="var(--canvas,#f7f8fa)" strokeWidth="7.4" />
      <path d={d} stroke={color[0]} strokeWidth="5.6" />
      {color[0] !== color[1] && <path d={d} stroke={color[1]} strokeWidth="3.2" />}
    </g>
  )
}

export function Plug({ x, y, left = false }) {
  return (
    <g pointerEvents="none" transform={`translate(${x} ${y}) scale(${left ? -1 : 1} 1)`}>
      <rect
        x="-7"
        y="-7.5"
        width="28"
        height="15"
        rx="2.6"
        fill="#232d69"
        stroke="#74bce0"
        strokeWidth="1.1"
      />
      <path d="M-4-4H16" stroke="#95d7f0" strokeWidth="1.3" />
      <rect x="1" y="-1.7" width="8" height="4.5" rx=".7" fill="#fffdf3" />
      <path d="M13-1V5M16-1V5" stroke="#74bce0" strokeWidth="1.2" />
    </g>
  )
}

function Ldr() {
  return (
    <g transform="translate(111 0)">
      <circle r="31" cx="2" cy="1.5" fill="#232d69" />
      <circle cy="-2" r="30.5" fill="#fffdf3" stroke="#232d69" strokeWidth="2.3" />
      <circle cy="-2" r="26.5" fill="#ff7800" />
      <g
        transform="translate(0 -2) rotate(90)"
        fill="none"
        stroke="#fffdf3"
        strokeWidth="4"
        strokeLinecap="round"
      >
        <path d="M-13-18h24a4.5 4.5 0 0 1 0 9h-26a4.5 4.5 0 0 0 0 9h30a4.5 4.5 0 0 1 0 9h-26a4.5 4.5 0 0 0 0 9h24" />
      </g>
      {[-24, 24].map((x) => (
        <circle key={x} cx={x} cy="-2" r="3.6" fill="#232d69" stroke="#fffdf3" strokeWidth="1.2" />
      ))}
    </g>
  )
}

function Smd({ x, y, label = '103' }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        x="-9"
        y="-4.5"
        width="18"
        height="9"
        rx="1"
        fill="#fffdf3"
        stroke="#232d69"
        strokeWidth="1.2"
      />
      <rect x="-6" y="-4.5" width="12" height="9" rx=".7" fill="#232d69" />
      <text textAnchor="middle" y="1.8" fontSize="5.6" fontFamily="monospace" fill="#fffdf3">
        {label}
      </text>
    </g>
  )
}

function IC({ count, width, height, pitch, marking, size }) {
  return (
    <g>
      {[-1, 1].map((side) => (
        <g key={side} transform={`translate(0 ${(side * height) / 2})`}>
          {series(count).map((i) => (
            <rect
              key={i}
              x={(i - (count - 1) / 2) * pitch - 1.8}
              y="-7"
              width="3.6"
              height="14"
              rx=".7"
              fill="#fffdf3"
            />
          ))}
        </g>
      ))}
      <rect
        x={-width / 2 + 1}
        y={-height / 2 + 1.6}
        width={width}
        height={height}
        rx="1.7"
        fill="#0d4695"
        opacity=".8"
      />
      <rect
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        rx="1.6"
        fill="#232d69"
        stroke="#232d69"
      />
      <path
        d={`M${-width / 2 + 1} ${height / 2 - 1}v${-height + 2}h${width - 2}`}
        stroke="#95d7f0"
        fill="none"
        strokeWidth=".8"
      />
      <circle
        cx={-width / 2 + 4}
        cy={height / 2 - 3.5}
        r="1.7"
        fill="#232d69"
        stroke="#95d7f0"
        strokeWidth=".6"
      />
      <text y={size * 0.34} fill="#fffdf3" textAnchor="middle" fontSize={size} fontWeight="600">
        {marking}
      </text>
    </g>
  )
}

function DigitalModule({ kind, value }) {
  const spi = kind === 'mcp3008'
  return (
    <g fill="#232d69" fontSize="7.5" fontWeight="600" textAnchor="middle">
      <path d="M47-38V37M53-16H95M53 16H95" stroke="#0d4695" opacity=".65" strokeWidth=".8" />
      {[-27, 27].map((y) => (
        <g key={y} transform={`translate(142 ${y})`}>
          <circle r="8" fill="#fffdf3" stroke="#232d69" strokeWidth=".7" />
          <circle r="5.6" fill="#232d69" />
          <circle r="4.4" cy="1" fill="#74bce0" />
        </g>
      ))}
      {spi ? (
        <>
          <text x="74" y="-28">
            SPI ADC
          </text>
          <g transform="translate(74 0)">
            <IC count={8} width={44} height={23} pitch={5.3} marking="MCP3008" size={7.4} />
          </g>
          <rect x="58" y="25" width="14" height="8" fill="#fffdf3" rx="1" />
          <rect x="61" y="25" width="8" height="8" fill="#ff7800" rx="1" />
          <Smd x={85} y={29} label="103" />
          <text x="117" y="34" fontSize="9">
            CH0
          </text>
          <g transform="translate(125 0)">
            <circle r="22.5" cy="2" fill="#232d69" />
            <circle r="22.5" fill="#fffdf3" stroke="#232d69" />
            <circle r="20.5" fill="#232d69" />
            {series(28).map((i) => (
              <path
                key={i}
                d="M0-20.5v3"
                transform={`rotate(${(i * 360) / 28})`}
                stroke="#95d7f0"
                strokeWidth="1.65"
              />
            ))}
            <circle r="16.5" fill="#232d69" stroke="#0d4695" />
            <path
              d="M0-20v12"
              transform={`rotate(${(value * 270) / 1023 - 135})`}
              stroke="#ff7800"
              strokeWidth="4"
            />
          </g>
        </>
      ) : (
        <>
          <text x="75" y="-26" fontSize="10">
            TMP102
          </text>
          <g transform="translate(75 0)">
            <IC count={3} width={30} height={21} pitch={10} marking="T7" size={8.5} />
          </g>
          <text x="75" y="33" fontFamily="monospace" fontSize="9">
            0x48
          </text>
          <Smd x={114} y={-24} label="472" />
          <Smd x={114} y={24} label="472" />
          <g transform="translate(121 0)">
            <path
              d="M-3-11a3 3 0 0 1 6 0V4a5.8 5.8 0 1 1-6 0Z"
              fill="none"
              stroke="#232d69"
              strokeWidth="1.8"
            />
            <circle r="3" cy="9" />
            <path d="M0 9V-5M8-9H13M8-4H11M8 1H13" stroke="#232d69" strokeWidth="1.5" />
          </g>
        </>
      )}
    </g>
  )
}

function SensorFace({ kind, value }) {
  if (kind === 'tmp102' || kind === 'mcp3008') return <DigitalModule kind={kind} value={value} />
  if (kind === 'light') return <Ldr />
  if (kind === 'pot')
    return (
      <g transform={'translate(111 0) rotate(' + (value * 2.7 - 135) + ')'}>
        <circle r="32" fill="#fffdf3" stroke="#232d69" strokeWidth="2" />
        <circle r="29" fill="#232d69" stroke="#232d69" strokeWidth="2" />
        {series(32).map((i) => (
          <path
            key={i}
            transform={'rotate(' + i * 11.25 + ')'}
            d="M0-29v4"
            stroke="#95d7f0"
            strokeWidth="2"
          />
        ))}
        <circle r="23" fill="#232d69" />
        <path d="M0-29v17" stroke="#ff7800" strokeWidth="4.5" />
      </g>
    )
  if (kind === 'temp')
    return (
      <g transform="translate(107 0)">
        {[-15, 0, 15].map((y) => (
          <path key={y} d={'M-30 ' + y + 'h36'} stroke="#fffdf3" strokeWidth="4" />
        ))}
        <path fill="#232d69" stroke="#0d4695" d="M-16 -23L-6-29H16L26-19V19L16 29H-6L-16 23Z" />
        <text fill="white" x="6" y="3" textAnchor="middle" fontSize="10" transform="rotate(-90 6 0)">
          TMP36
        </text>
      </g>
    )
  if (kind === 'button')
    return (
      <g transform="translate(110 0)">
        <rect x="-29" y="-29" width="58" height="58" rx="5" fill="#232d69" />
        <rect x="-26" y="-27" width="52" height="52" rx="5" fill="#fffdf3" />
        {series(4).map((n) => (
          <circle key={n} transform={'rotate(' + 90 * n + ')'} cx="20" cy="20" r="3" fill="#232d69" />
        ))}
        <circle
          r={value ? 19 : 22}
          cy={value ? 1 : -2}
          fill="#ff7800"
          stroke="#232d69"
          strokeWidth="2"
        />
      </g>
    )
  if (kind === 'motion')
    return (
      <g transform="translate(109 0)">
        <circle r="32" fill="#74bce0" stroke="white" />
        {[11, 21, 30].map((r) => (
          <g key={r}>
            <circle r={r} fill="none" stroke="white" opacity=".7" />
            {series(16).map((n) => (
              <path
                key={n}
                d={'M0 ' + r + 'l' + (r === 21 ? -4 : 4) + ' -9'}
                stroke="white"
                opacity=".65"
                transform={'rotate(' + n * 22.5 + ')'}
              />
            ))}
          </g>
        ))}
      </g>
    )
  return (
    <g>
      {[63, 122].map((x) => (
        <g key={x} transform={'translate(' + x + ' 0)'}>
          <circle r="29" fill="#fffdf3" stroke="#232d69" />
          <circle r="24" fill="#232d69" stroke="#fffdf3" />
          {series(13).map((i) => (
            <path
              key={i}
              d={'M' + (3 * i - 18) + ' -12v24M-12 ' + (3 * i - 18) + 'h24'}
              stroke="#74bce0"
              strokeWidth=".9"
            />
          ))}
        </g>
      ))}
    </g>
  )
}

export function Sensor({ kind, value, pin }) {
  const dist = kind === 'distance'
  return (
    <g>
      <rect x="10" y="-37" width="151" height="82" rx="9" fill="#232d69" />
      <rect
        x="6"
        y="-41"
        width="150"
        height="81"
        rx="8"
        fill="#95d7f0"
        stroke="#232d69"
        strokeWidth="2.7"
      />
      <path d="M71 38l78-76h1v73l-1 3z" fill="#74bce0" />
      <path d="M76 37l76-73v72z" fill="url(#circuitRaster)" opacity=".6" />
      <path d="M10 32V-31Q10-37 16-37H148" stroke="#fffdf3" strokeWidth="2" fill="none" />
      <path
        d="M20-20H51L66-35H119M16 20H39L50 31H94M12 0H43L56 13H100M15 5H43L51-3H92"
        stroke="#0d4695"
        strokeWidth="1.75"
        fill="none"
        opacity=".38"
      />
      {!headers[kind] && (
        <>
          <circle cx="57" cy="0" r="9" fill="#fffdf3" stroke="#232d69" />
          <circle cx="57" cy="0" r="6" fill="#0d4695" stroke="#232d69" strokeWidth="1.5" />
          <Smd x={59} y={-21} />
          <Smd x={59} y={21} label="102" />
          <path d="M72 -29v58" stroke="#fff" opacity=".55" />
          <text
            x="109"
            y="37"
            fontSize="7"
            fontWeight="700"
            textAnchor="middle"
            fontFamily="monospace"
            fill="#232d69"
          >
            {{ light: 'LDR', motion: 'PIR', pot: '10K', temp: 'TMP36', button: 'KEY' }[kind]}
          </text>
        </>
      )}
      <SensorFace kind={kind} value={value} />
      {contacts({ kind, pin }).map(({ label, pad, y }) => (
        <g key={pad} transform={`translate(0 ${y})`}>
          <g transform={kind === 'mcp3008' ? 'scale(1 .76)' : undefined}>
            <rect x="1" y="-4" width="19" height="8" fill="#fffdf3" />
            <rect
              x="-15"
              y="-7"
              width="32"
              height="14"
              fill="#232d69"
              rx="2"
              stroke="#74bce0"
              strokeWidth="1.1"
            />
            <path d="M-11-3V4M-8-3V4" stroke="#74bce0" strokeWidth="1.2" />
            <path stroke="#95d7f0" d="M-14-6H15" />
            <rect x="5" y="-2" width="8" height="4" fill="#fffdf3" />
          </g>
          <text
            x={dist ? 25 : 30}
            textAnchor="middle"
            y="3.7"
            fill="#232d69"
            fontSize={kind === 'mcp3008' || dist ? 8 : kind === 'tmp102' ? 10 : 11}
            fontWeight="600"
          >
            {label}
          </text>
        </g>
      ))}
    </g>
  )
}

export function LED({ brightness }) {
  const light = brightness > 0 ? Math.sqrt(brightness / 100) : 0
  return (
    <g strokeLinejoin="round">
      <g opacity={light} pointerEvents="none">
        <circle r="51" cy="-8" fill="url(#lampRaster)" opacity=".7" />
        <g transform="translate(0 -9)" stroke="#ff7800" strokeWidth="3.5" strokeLinecap="round">
          {[-122, -94, -66, -38, -10, 18, 46, 74, 102, 130].map((deg, i) => (
            <path key={deg} transform={`rotate(${deg})`} d={i % 2 ? 'M0-36v-14' : 'M0-36v-8'} />
          ))}
        </g>
      </g>
      <path d="M-11 13V90M12 13V114" fill="none" stroke="#232d69" strokeWidth="6" />
      <path d="M-11 13V90M12 13V114" fill="none" stroke="#95d7f0" strokeWidth="2.5" />
      <path
        d="M-16 28h10v4q4 4 2.5 11v17q2 6-2.5 11v3h-10v-3q-5-5-3-11V43q-2-6 3-11Z"
        fill="#fffdf3"
        stroke="#232d69"
        strokeWidth="2.5"
      />
      {['#ff7800', '#ff7800', '#8c4626', '#e1ac32'].map((color, i) => (
        <rect key={i} x="-18.4" y={[35, 43, 51, 63][i]} width="14.8" height="4.4" fill={color} />
      ))}
      <path d="M-20 11V-10A22 22 0 0 1 24-10V11h4v11h-52V11Z" fill="#232d69" />
      <path
        d="M-22 8V-14A22 22 0 0 1 22-14V8h4v11h-52V8Z"
        fill="#932f36"
        stroke="#232d69"
        strokeWidth="3"
      />
      <path d="M-20 7V-14A20 20 0 0 1 17-24L-7 7Z" fill="#cc4b32" />
      <path d="M-10 10V-5H-5L2 1H10V10" stroke="#232d69" fill="none" strokeWidth="3" />
      <path
        d="M-22 8V-14A22 22 0 0 1 22-14V8h4v11h-52V8Z"
        fill="#ff6013"
        opacity={light}
        stroke="#232d69"
        strokeWidth="3"
      />
      <g opacity={light}>
        <circle cy="-11" r="13.5" fill="#ff8611" />
        <path d="M-7-11L-3-13 0-23 4-13 12-10 4-7 0 2-3-7-11-10Z" fill="#fffdf3" />
      </g>
      <rect
        x="-26"
        y="8"
        width="52"
        height="11"
        rx="2"
        fill="#b53a2b"
        stroke="#232d69"
        strokeWidth="2.8"
      />
      <rect x="-24.5" y="9.5" width="49" height="8" rx="1" fill="#ff7800" opacity={light} />
      <path
        d="M-15-6v-8q0-9 10-14M-21 12h11"
        stroke="#fffdf3"
        strokeWidth="3.6"
        strokeLinecap="round"
        opacity={0.65 + 0.35 * light}
        fill="none"
      />
    </g>
  )
}
