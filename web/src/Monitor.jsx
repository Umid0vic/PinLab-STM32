import { browserMode } from './api'
import React, { useLayoutEffect, useRef, useState } from 'react'
import {
  Terminal,
  Activity,
  Cable,
  Cpu,
  Trash2,
  ChevronDown,
  ChevronUp,
  Send,
  ChevronRight,
  Download,
} from 'lucide-react'
import { formatTime, hex, download } from './hardware'

// Keep the newest lines visible as the panel resizes. Scrolling up pauses
// automatic following until the reader returns to the bottom.
function Log({ entries, label, showError = false, trace, children }) {
  const ref = useRef()
  const following = useRef(true)
  useLayoutEffect(() => {
    const el = ref.current
    const resize = new ResizeObserver(() => {
      if (following.current) el.scrollTop = el.scrollHeight
    })
    resize.observe(el)
    return () => resize.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = ref.current
    if (showError || !entries.length) following.current = !showError
    if (showError) el.scrollTop = 0
    else if (following.current) el.scrollTop = el.scrollHeight
  }, [entries, showError])
  function onScroll({ currentTarget: el }) {
    following.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 3
  }
  return (
    <div className="logViewport">
      <div
        className={trace ? 'stream trace' : 'stream'}
        role="log"
        aria-label={label}
        ref={ref}
        onScroll={onScroll}
      >
        {children}
      </div>
    </div>
  )
}

function Serial({ board }) {
  const { logs, phase, diagnostic } = board
  const [msg, setMsg] = useState('')
  return (
    <>
      <Log entries={logs} label="Serial output" showError={diagnostic && phase === 'Error'}>
        {diagnostic && <pre className={phase === 'Error' ? 'error' : 'warn'}>{diagnostic}</pre>}
        {!logs.length && !diagnostic && (
          <div className="empty">
            {phase === 'Building'
              ? browserMode
                ? 'Preparing local compiler and Cortex-M3 firmware…'
                : 'Compiling main.c for Cortex-M3…'
              : phase === 'Ready'
                ? 'Run the program to see USART1 output.'
                : phase === 'Finished'
                  ? 'Program returned from main.'
                  : 'Waiting for serial output…'}
          </div>
        )}
        {logs.map(({ text, time, complete }, i) =>
          text || complete ? (
            <div className="message" key={i}>
              <time>{formatTime(time, true)}</time>
              <span>
                {text.split(/\b(ON|OFF)\b/g).map((part, k) =>
                  k % 2 ? (
                    <b className={part} key={k}>
                      {part}
                    </b>
                  ) : (
                    part
                  ),
                )}
              </span>
            </div>
          ) : null,
        )}
      </Log>
      <form
        className="send"
        onSubmit={(e) => {
          e.preventDefault()
          if (msg && board.phase === 'Running') {
            board.send(msg)
            setMsg('')
          }
        }}
      >
        <ChevronRight size={16} />
        <input
          aria-label="Serial input"
          maxLength="255"
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
          placeholder="Send a message…"
        />
        <button title="Send to USART1 with newline" disabled={!msg || phase !== 'Running'}>
          <Send size={15} />
        </button>
      </form>
    </>
  )
}
function Trace({ events }) {
  return (
    <Log entries={events} label="Bus transactions" trace>
      {!events.length && (
        <div className="empty">Run an I²C, SPI or DMA lesson to see transfers here.</div>
      )}
      {events.map(({ time, bus, detail }, index) => (
        <div className="message" key={index}>
          <time>{formatTime(time, true)}</time>
          <strong className={bus}>{bus}</strong>
          <span>{detail}</span>
        </div>
      ))}
    </Log>
  )
}

function Registers({ frame }) {
  const [decimal, setDecimal] = useState(false)
  if (!frame) return <div className="stream empty">Run or step the program to inspect registers.</div>
  return (
    <div className="regScroll">
      <div className="disasm">
        <code>{hex(frame.registers.pc)}</code>
        <strong>{frame.asm || '—'}</strong>
        <button
          className="fmt"
          title={decimal ? 'Show hexadecimal values' : 'Show decimal values'}
          onClick={() => setDecimal(!decimal)}
        >
          {decimal ? 'DEC' : 'HEX'}
        </button>
      </div>
      {[frame.registers, frame.apb].map((group, i) => (
        <div key={i}>
          {i === 1 && <div className="regtitle">Peripheral registers</div>}
          <div className={'reggrid grid' + i}>
            {Object.entries(group).map(([name, value]) => (
              <div key={name}>
                <span>{name.toUpperCase()}</span>
                <code>{decimal ? value : hex(value)}</code>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function Scope({ samples }) {
  const [signal, set] = useState(() =>
    samples.at(-1)?.tmp102 != null ? 'tmp102' : samples.at(-1)?.mcp3008 != null ? 'mcp3008' : 'adc',
  )
  const maxima = {
    adc: 4095,
    adc3: 4095,
    button: 1,
    motion: 1,
    distance: 400,
    mcp3008: 1023,
    tmp102: 165,
  }
  const current = samples.at(-1)
  useLayoutEffect(() => {
    if (
      (!current?.patches && /^P[AB]/.test(signal)) ||
      (current?.bread && ['button', 'motion', 'distance', 'tmp102', 'mcp3008'].includes(signal))
    )
      set('adc')
  }, [signal, !!current?.patches, current?.bread])
  const last = current?.t || 0
  const end = Math.max(10000, last),
    start = end - 10000
  const height = (d) => 100 - 90 * d
  const poly = (key, n) =>
    samples
      .filter((s) => s.t >= start)
      .map((s, i) =>
        [
          i ? 'L' : 'M',
          ((s.t - start) / 10000) * 600,
          height(((s.patches?.[key] ?? s[key] ?? 0) + (key === 'tmp102' ? 40 : 0)) / n),
        ].join(' '),
      )
      .join(' ')
  return (
    <div className="scope">
      <div className="plotLegend">
        <select aria-label="Plot input" value={signal} onChange={(e) => set(e.target.value)}>
          <option value="adc">PA0 · ADC</option>
          <option value="adc3">PA3 · ADC</option>
          {current?.patches &&
            ['PA1', 'PA2', 'PA4', 'PA5', 'PA6', 'PA7', 'PB0', 'PB1'].map((pin) => (
              <option key={pin} value={pin}>
                {pin} · ADC
              </option>
            ))}
          {!current?.bread && (
            <>
              <option value="button">{current?.buttonPin ?? 'PA1'} · Button</option>
              <option value="motion">{current?.motionPin ?? 'PA2'} · PIR</option>
              <option value="distance">Range · cm</option>
              <option value="tmp102">TMP102 · °C</option>
              <option value="mcp3008">MCP3008 · CH0</option>
            </>
          )}
        </select>
        <b>{Number(current?.patches?.[signal] ?? current?.[signal] ?? 0)}</b>
        <span>
          {current ? (current.ledPin ?? 'Open') : 'PB0'}
          <small> · LED</small> <b>{samples.at(-1)?.led ?? 0}%</b>
        </span>
      </div>
      <svg viewBox="0 0 600 110" preserveAspectRatio="none">
        {[10, 32.5, 55, 77.5, 100].map((y) => (
          <path key={y} d={'M0 ' + y + 'h600'} stroke="var(--terminal-edge)" strokeDasharray="3 4" />
        ))}
        <path
          d={poly(signal, maxima[signal] ?? 4095)}
          stroke="var(--terminal-orange)"
          fill="none"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={poly('led', 100)}
          stroke="var(--terminal-mint)"
          fill="none"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="axis">
        <span>{formatTime(start)}</span>
        <span>
          10 s<small> · sampled levels</small>
        </span>
        <span>{formatTime(end)}</span>
      </div>
    </div>
  )
}
const tabs = [
  ['serial', 'Serial monitor', 'Serial', Terminal],
  ['bus', 'Bus trace', 'Bus', Cable],
  ['registers', 'Registers', 'Regs', Cpu],
  ['plot', 'Plotter', 'Plotter', Activity],
]

export function Monitor({ board, panel, setPanel, collapsed, setCollapsed }) {
  return (
    <section className={'monitor ' + (collapsed ? 'collapsed' : '')}>
      <div className="monitorBar">
        {tabs.map(([key, title, shortTitle, Icon]) => (
          <button
            key={key}
            title={title}
            aria-label={title}
            aria-pressed={panel === key}
            className={'monitorTab ' + (panel === key ? 'current' : '')}
            onClick={() => {
              setPanel(key)
              setCollapsed(false)
            }}
          >
            <Icon size={16} />
            <span className="tabTitle">{title}</span>
            <span className="tabShort">{shortTitle}</span>
          </button>
        ))}
        <div className="spacer" />
        {panel === 'bus' && (
          <>
            <button
              title="Download trace"
              disabled={!board.events.length}
              onClick={() =>
                download(
                  'bus-trace.tsv',
                  [
                    'ms\tbus\ttransaction',
                    ...board.events.map((e) => [e.time, e.bus, e.detail].join('\t')),
                  ].join('\n'),
                )
              }
            >
              <Download size={15} />
            </button>
            <button title="Clear trace" onClick={board.clearEvents}>
              <Trash2 size={15} />
            </button>
          </>
        )}
        {panel === 'serial' && (
          <>
            <button
              title="Download serial log"
              disabled={!board.logs.length}
              onClick={() => download('serial.txt', board.logs.map((l) => l.text).join('\n'))}
            >
              <Download size={15} />
            </button>
            <button title="Clear serial monitor" onClick={board.clear}>
              <Trash2 size={15} />
            </button>
          </>
        )}
        <button
          title={collapsed ? 'Show monitor' : 'Collapse monitor'}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>
      </div>
      {!collapsed &&
        (panel === 'serial' ? (
          <Serial board={board} />
        ) : panel === 'bus' ? (
          <Trace events={board.events} />
        ) : panel === 'registers' ? (
          <Registers frame={board.frame} />
        ) : (
          <Scope samples={board.samples} />
        ))}
    </section>
  )
}
