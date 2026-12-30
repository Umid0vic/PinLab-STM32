import React, { memo } from 'react'

import { topPins, bottomPins } from './wiring'
export { topPins, bottomPins }

const range = (n) => Array.from({ length: n }, (_, i) => i)

// A small palette of solid inks keeps the component outlines distinct at
// board scale. Plated contacts and gull-wing leads stay sharp when zooming.
function Materials() {
  return (
    <defs>
      <pattern id="bp-raster" width="4" height="4" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r=".75" fill="#95d7f0" />
        <circle cx="3" cy="3" r=".75" fill="#95d7f0" />
      </pattern>
      <g id="bp-pin">
        <rect x="-9.5" y="-9" width="19" height="18" rx="4" fill="#232d69" />
        <circle r="6" fill="none" stroke="#74bce0" strokeWidth="1.5" />
        <rect x="-3.2" y="-3.2" width="6.4" height="6.4" rx=".8" fill="#fffdf3" />
      </g>
      <g id="bp-via">
        <circle r="1.8" fill="#232d69" stroke="#95d7f0" strokeWidth=".8" />
      </g>
      <g id="bp-cap">
        <rect x="-8.5" y="-3.5" width="18" height="9.5" rx="1.5" fill="#232d69" />
        <rect x="-9" y="-4.2" width="18" height="8.4" rx="1.3" fill="#fffdf3" />
        <rect x="-5.5" y="-4.3" width="11" height="8.6" rx=".7" fill="#74bce0" />
      </g>
      <g id="bp-r">
        <use href="#bp-cap" />
        <rect x="-6" y="-4.3" width="12" height="8.6" rx=".7" fill="#232d69" />
      </g>
      <g id="bp-leg">
        <rect x="-2.1" y="-47" width="4.3" height="13" rx="1" fill="#95d7f0" />
        <rect x="-2.1" y="-47" width="4.3" height="4" rx=".8" fill="#fffdf3" />
      </g>
      <g id="bp-leg-row">
        {range(12).map((i) => (
          <use key={i} href="#bp-leg" x={(i - 5.5) * 5.9} />
        ))}
      </g>
      <g id="bp-jumper">
        <use href="#bp-pin" y="-22" />
        <rect x="-9" y="-9" width="21" height="44" rx="3" fill="#232d69" />
        <rect
          x="-10.3"
          y="-11"
          width="20.6"
          height="43"
          rx="3"
          fill="#ff7800"
          stroke="#232d69"
          strokeWidth="1.4"
        />
        <path d="M-8 29V-8H7M-8 10H8" stroke="#fffdf3" fill="none" strokeWidth="1.5" />
        {[0, 21].map((y) => (
          <g key={y} transform={`translate(0 ${y})`}>
            <rect x="-5" y="-5" width="10" height="10" rx="1.4" fill="#232d69" />
            <rect x="-2.5" y="-2.5" width="5" height="5" fill="#fffdf3" />
          </g>
        ))}
      </g>
    </defs>
  )
}

function Traces() {
  return (
    <g fill="none" strokeWidth="1.5" strokeLinejoin="round">
      {[0, 1].map((row) => (
        <g key={row} transform={row ? 'translate(0 180) scale(1 -1)' : undefined}>
          {range(20).map((i) => {
            const x = 21 + i * 22,
              y = 35 + (i % 3) * 4,
              dx = i < 10 ? 18 : -18,
              endY = 63 + (i % 4) * 4
            return (
              <g key={i}>
                <path d={`M${x} 34V${y}l${dx} 18V${endY}`} stroke="#74bce0" opacity=".56" />
                <use href="#bp-via" x={x + dx} y={endY} />
              </g>
            )
          })}
          <path
            d="M6 17V40L18 52H79L90 41H155L177 63H212L226 77M456 16V35L447 44H405L391 58V89H316L275 48V35"
            stroke="#232d69"
            opacity=".8"
            strokeWidth="2.8"
          />
          {range(5).map((i) => (
            <path
              key={i}
              transform={`translate(${-i * 6} 0)`}
              d="M201 36L238 73M324 36L283 77"
              stroke="#74bce0"
              opacity=".58"
            />
          ))}
        </g>
      ))}
    </g>
  )
}

function Usb() {
  return (
    <g transform="translate(0 90)">
      <title>Micro-USB • PA11 (D−), PA12 (D+)</title>
      {range(5).map((i) => (
        <rect key={i} x="43" y={i * 6 - 14} width="12" height="4" rx=".9" fill="#fffdf3" />
      ))}
      {[-35, 35].map((y) => (
        <g key={y}>
          <rect
            x="4"
            y={y - 5}
            width="14"
            height="10"
            rx="2.5"
            fill="#74bce0"
            stroke="#232d69"
            strokeWidth="2"
          />
          <rect
            x="31"
            y={y - 5}
            width="14"
            height="10"
            rx="2.5"
            fill="#74bce0"
            stroke="#232d69"
            strokeWidth="2"
          />
        </g>
      ))}
      <rect x="-10" y="-33" width="63" height="70" rx="5" fill="#232d69" />
      <path d="M-10-33H44L49-28V28L44 33H-10Z" fill="#95d7f0" stroke="#232d69" strokeWidth="2.6" />
      <path d="M-9-28H46V-1L19 26H-9Z" fill="#fffdf3" />
      <path d="M-10-34V34" stroke="#232d69" strokeWidth="6" />
      <path d="M-11-34V34" stroke="#fffdf3" strokeWidth="2" />
      <path d="M-6 28H40L45 23" stroke="#0d4695" strokeWidth="2" fill="none" />
      {[-14, 14].map((y) => (
        <g key={y} transform={`translate(0 ${y})`}>
          <path d="M0-5H14L18-2V2L14 5H0Z" fill="#232d69" />
          <rect x="29" y="-4.5" width="12" height="9" rx="1.7" fill="#232d69" />
          <path d="M29-2H34V2H29Z" fill="#74bce0" />
        </g>
      ))}
      <path d="M-7 0H19L22 3H33L36 0H47" fill="none" stroke="#0d4695" strokeWidth="1.6" />
    </g>
  )
}

function Crystal() {
  return (
    <g transform="translate(168 125) scale(.95)">
      <title>8 MHz crystal oscillator</title>
      <rect x="-42" y="-15" width="88" height="37" rx="18" fill="#232d69" />
      <rect
        x="-44"
        y="-18"
        width="87"
        height="36"
        rx="18"
        fill="#74bce0"
        stroke="#232d69"
        strokeWidth="2.5"
      />
      <rect
        x="-40"
        y="-15"
        width="78"
        height="27"
        rx="13.5"
        fill="#fffdf3"
        stroke="#0d4695"
        strokeWidth="1.8"
      />
      <path
        d="M-30-10Q-36-8-35-3M28 6Q33 4 33-1"
        fill="none"
        stroke="#74bce0"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <text
        y="2.5"
        fill="#232d69"
        fontFamily="monospace"
        fontWeight="700"
        fontSize="11"
        letterSpacing=".4"
      >
        8.000
      </text>
    </g>
  )
}

function Microcontroller() {
  return (
    <g transform="translate(250 90) rotate(-45) scale(.955)">
      <title>STM32F103C8T6 • Arm Cortex-M3 • LQFP48</title>
      {range(4).map((i) => (
        <use key={i} href="#bp-leg-row" transform={`rotate(${i * 90})`} />
      ))}
      <rect x="-37" y="-37" width="74" height="76" rx="6" fill="#232d69" />
      <path d="M-34 25V-29Q-34-34-29-34H30" stroke="#74bce0" strokeWidth="1.4" fill="none" />
      <path d="M-33 9L8-32H31V33H-33Z" fill="url(#bp-raster)" opacity=".15" />
      <circle cx="-27" cy="-27" r="3" fill="#ff7800" />
      <circle cx="-41" cy="-41" r="2.1" fill="#fffdf3" />
      <g fill="#fffdf3">
        <g transform="translate(-18 -26) skewX(-17)">
          <path d="M5 0H29V3H6Q4 3 6 5L12 10Q16 15 10 16H0V13H9Q11 13 9 11L3 6Q-1 1 5 0ZM11 4H31V7H23V16H19V7H14Z" />
        </g>
        <text y="1" fontSize="10.6" letterSpacing=".4">
          STM32
        </text>
        <text y="12" fontSize="9.7" letterSpacing=".3">
          F103C8T6
        </text>
        <text y="24" fontSize="7.5" fill="#95d7f0">
          CORTEX-M3
        </text>
      </g>
    </g>
  )
}

function Regulator() {
  return (
    <g transform="translate(354 108)">
      <title>3.3 V voltage regulator</title>
      <rect x="-13" y="-26" width="26" height="16" rx="1.6" fill="#95d7f0" />
      {[-15, 0, 15].map((x) => (
        <rect key={x} x={x - 4} y="9" width="8" height="16" rx="1.25" fill="#fffdf3" />
      ))}
      <rect x="-24.5" y="-15.5" width="49" height="33" rx="3" fill="#232d69" />
      <path d="M-22 12V-13H22" stroke="#74bce0" strokeWidth="1.6" fill="none" />
      <text y="-1" fontSize="8.4">
        AMS1117
      </text>
      <text y="10" fontSize="8" fill="#95d7f0">
        3.3
      </text>
    </g>
  )
}

const Board = memo(function Board() {
  return (
    <>
      <Materials />
      <rect x="5" y="-5" width="460" height="180" rx="11" fill="#232d69" />
      <rect width="460" height="180" rx="10" fill="#0d4695" stroke="#232d69" strokeWidth="3" />
      <path d="M3 165V11Q3 3 11 3H446" stroke="#95d7f0" fill="none" strokeWidth="1.8" />
      <path d="M416 33h39v112h-39zM4 35h43v110H4z" fill="url(#bp-raster)" opacity=".53" />
      <Traces />
      <g fill="none" stroke="#95d7f0" strokeWidth="1.1">
        <rect x="9.5" y="2.7" width="441" height="20.8" rx="1.5" />
        <rect x="9.5" y="156.5" width="441" height="20.8" rx="1.5" />
        <rect x="92" y="53" width="46" height="68" rx="1" />
        <path d="M141 44H139V92H190V44H187M122 44H128V50M306 86H315V73M189 82V92H196M244 142L250 148L256 142" />
        <path d="M382 44H410V84H382ZM382 92H410V132H382Z" />
      </g>
      {/* The solder pads, chip resistors and decoupling capacitors. */}
      {[
        [21, 41],
        [43, 140],
        [63, 76, 90],
        [63, 102, 90],
        [80, 41],
        [78, 133, 90],
        [102, 138],
        [193, 51, 90],
        [220, 42],
        [219, 138],
        [284, 45],
        [316, 100],
        [310, 127],
        [339, 67],
        [370, 70, 90],
        [356, 140],
        [395, 139],
        [421, 137],
      ].map(([x, y, a = 0], i) => (
        <use key={i} href="#bp-cap" transform={`translate(${x} ${y}) rotate(${a})`} />
      ))}
      {[
        [22, 140],
        [44, 41],
        [62, 52],
        [76, 77, 90],
        [76, 103, 90],
        [102, 126],
        [203, 51, 90],
        [311, 64],
        [285, 135],
        [314, 76],
        [314, 113],
        [339, 79],
        [354, 69, 90],
        [396, 78],
        [396, 126],
      ].map(([x, y, a = 0], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${a})`}>
          <use href="#bp-r" />
          <text y="1.6" fontSize="4.6" fill="#fffdf3" fontWeight="500">
            {
              [
                '103',
                '102',
                '152',
                '220',
                '220',
                '103',
                '103',
                '103',
                '102',
                '103',
                '0',
                '103',
                '102',
                '511',
                '102',
              ][i]
            }
          </text>
        </g>
      ))}
      <g transform="translate(332 47)">
        <title>32.768 kHz crystal</title>
        <path d="M19-4H35L38-7M19 4H35L38 8" stroke="#95d7f0" strokeWidth="2" fill="none" />
        <rect x="-27" y="-8" width="54" height="19" rx="3" fill="#232d69" />
        <rect
          x="-28"
          y="-10"
          width="54"
          height="19"
          rx="2.5"
          fill="#95d7f0"
          stroke="#232d69"
          strokeWidth="2"
        />
        <path d="M-21-5H19" stroke="#fffdf3" strokeWidth="3" />
        <path d="M-25-10V9M22-10V9" stroke="#0d4695" strokeWidth="1.8" />
      </g>
      <Usb />
      <use href="#bp-jumper" x="104" y="87" />
      <use href="#bp-jumper" x="126" y="87" />
      <g fontSize="8.5">
        <text x="104" y="49">
          B0
        </text>
        <text x="126" y="49">
          B1
        </text>
        <text x="87" y="68">
          1
        </text>
        <text x="87" y="112">
          0
        </text>
        <text x="165" y="102">
          RESET
        </text>
        <text x="396" y="53">
          PWR
        </text>
        <text x="396" y="102">
          C13
        </text>
      </g>
      <Crystal />
      <Microcontroller />
      <Regulator />
    </>
  )
})

function press(action, name) {
  if (!action) return {}
  return {
    role: 'button',
    className: 'bp-action',
    tabIndex: 0,
    'aria-label': name,
    style: { cursor: 'pointer' },
    onClick: (event) => {
      event.stopPropagation()
      action()
    },
    onKeyDown: (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        action()
      }
    },
  }
}

function ResetButton({ onReset }) {
  return (
    <g transform="translate(165 69)" {...press(onReset, 'Reset board')}>
      <title>Reset board</title>
      {[-13, 13].map((x) => (
        <rect key={x} x={x - 4} y="-26" width="8" height="52" rx="1" fill="#95d7f0" />
      ))}
      <rect x="-20" y="-20" width="45" height="45" rx="5" fill="#232d69" />
      <rect
        x="-22"
        y="-22"
        width="44"
        height="44"
        rx="5"
        fill="#fffdf3"
        stroke="#232d69"
        strokeWidth="2.6"
      />
      {[-15, 15].map((x) =>
        [-15, 15].map((y) => <circle key={x + ',' + y} cx={x} cy={y} r="2.7" fill="#232d69" />),
      )}
      <circle r="13.5" fill="#232d69" />
      <g className="bp-push">
        <circle r="11.4" cy="-1.7" fill="#ff7800" stroke="#232d69" strokeWidth="2" />
        <path d="M-7-3Q-6-8 0-9" stroke="#fffdf3" strokeWidth="2" strokeLinecap="round" fill="none" />
      </g>
      <circle className="bp-contact" r="14" />
    </g>
  )
}

function Header({ pins, y, onPin }) {
  return (
    <g>
      {pins.map((pin, i) => (
        <g
          key={i}
          transform={`translate(${21 + 22 * i} ${y})`}
          {...press(onPin && (() => onPin(pin)), pin)}
        >
          <title>{pin}</title>
          <use href="#bp-pin" />
          <rect x="-9.7" y="-9.7" width="19.4" height="19.4" rx="4" className="bp-contact" />
          <text
            y={y === 13 ? 20 : -12.7}
            fontSize="10.3"
            letterSpacing="-.38"
            paintOrder="stroke"
            stroke="#0d4695"
            strokeWidth="1.4"
          >
            {pin === 'VBAT' ? 'VB' : pin.replace(/^P/, '')}
          </text>
          <rect x="-10.7" y={y === 13 ? -10 : -21} width="21.4" height="31" fill="transparent" />
        </g>
      ))}
    </g>
  )
}

function DebugHeader({ onPin }) {
  return (
    <g>
      {[
        ['3V3', '3V3'],
        ['DIO', 'PA13'],
        ['CLK', 'PA14'],
        ['GND', 'GND'],
      ].map(([label, pin], i) => (
        <g
          key={label}
          transform={`translate(444 ${57 + 22 * i})`}
          {...press(onPin && (() => onPin(pin)), pin)}
        >
          <title>{`${label} • ${pin}`}</title>
          <text x="-22" y="3" fontSize="8.4">
            {label}
          </text>
          <rect x="-10" y="-10.7" width="31" height="21.4" rx="2" fill="#232d69" />
          <path d="M-8-3.1H29L32 0L29 3.1H-8Z" fill="#95d7f0" stroke="#232d69" strokeWidth="1.4" />
          <rect x="-2" y="-10.8" width="18" height="21.6" rx="1.4" fill="#232d69" stroke="#74bce0" />
          <path d="M0 9V-9H15" stroke="#fffdf3" strokeWidth=".8" fill="none" />
          <rect x="-2" y="-10" width="18" height="20" rx="2" className="bp-contact" />
        </g>
      ))}
    </g>
  )
}

function Indicator({ name, y, on }) {
  return (
    <g transform={`translate(396 ${y})`}>
      <title>{`${name} LED • ${on ? 'on' : 'off'}`}</title>
      <rect
        x="-10"
        y="-5.5"
        width="20"
        height="12"
        rx="1.6"
        fill="#95d7f0"
        stroke="#232d69"
        strokeWidth="1.2"
      />
      <rect x="-7" y="-6" width="14" height="12" rx="1.5" fill={on ? '#ff7800' : '#232d69'} />
      {on && (
        <>
          <circle r="3.5" fill="#fffdf3" />
          <path
            d="M-16-3l-3-2M-14 3l-4 2M16-3l3-2M14 3l4 2"
            stroke="#fffdf3"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}
    </g>
  )
}

export default function BluePill({ power = true, led = false, onReset, onPin }) {
  return (
    <g fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fill="#fffdf3" textAnchor="middle">
      <Board />
      <Header y={13} pins={topPins} onPin={onPin} />
      <Header y={167} pins={bottomPins} onPin={onPin} />
      <DebugHeader onPin={onPin} />
      <ResetButton onReset={onReset} />
      <Indicator name="PC13" y={110} on={power && led} />
      <Indicator name="Power" y={62} on={power} />
    </g>
  )
}
