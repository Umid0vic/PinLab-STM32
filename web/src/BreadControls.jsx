import React, { useEffect, useRef, useState } from 'react'
import {
  X,
  Copy,
  Trash2,
  ArrowLeftRight,
  RotateCw,
  Plus,
  ChevronRight,
  Download,
  Upload,
  Grid3X3,
  TriangleAlert,
  Check,
  Cable,
  BookOpen,
  ZapOff,
  SlidersHorizontal,
} from 'lucide-react'
import {
  components,
  socket,
  sockets,
  endpointName,
  partLabel,
  footprint,
  ledColors,
  palette,
  readCircuit,
} from './breadboard.js'
import { download } from './hardware'
import { formatVoltage, formatCurrent, Sample } from './BreadScene'

export function Tool({ icon: Icon, name, children, ...rest }) {
  return (
    <button type="button" className="bbTool" aria-label={name} title={name} {...rest}>
      <Icon size={16} />
      {children}
    </button>
  )
}

function Colors({ part, change }) {
  return (
    <div className="bbColors" role="group" aria-label="Color">
      {Object.entries(part.kind === 'led' ? ledColors : palette).map(([name, value]) => (
        <button
          key={name}
          style={{ '--swatch': value }}
          aria-label={name + ' ' + (part.kind === 'led' ? 'LED' : 'wire')}
          title={name}
          aria-pressed={name === part.color}
          onClick={() => change({ color: name })}
        />
      ))}
    </div>
  )
}
function Numeric({ part, config, change }) {
  const [draft, setDraft] = useState(null)
  const { min, max, unit, name, values } = config
  return (
    <div className="bbNumber">
      <label>
        <input
          type="number"
          step="any"
          min={min}
          max={max}
          value={draft ?? part.value}
          aria-label={name + ' value'}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.target.blur()
            if (e.key === 'Escape') {
              e.stopPropagation()
              e.target.value = part.value
              e.target.blur()
            }
          }}
          onBlur={(e) => {
            const n = e.target.valueAsNumber
            if (n > 0 && Number.isFinite(n)) change({ value: Math.max(min, Math.min(max, n)) })
            setDraft(null)
          }}
        />
        <span>{unit}</span>
      </label>
      <select
        value={values.includes(part.value) ? part.value : ''}
        aria-label={name + ' presets'}
        onChange={(e) => change({ value: +e.target.value })}
      >
        <option disabled value="">
          Presets
        </option>
        {values.map((n) => (
          <option key={n} value={n}>
            {partLabel({ ...part, value: n })}
          </option>
        ))}
      </select>
    </div>
  )
}

function Variable({ part, change }) {
  const n = part.value
  return (
    <label className="bbVariable">
      {part.kind === 'pot' ? 'Position' : 'Light'}
      <input
        type="range"
        min="0"
        max="100"
        value={n}
        aria-label={part.kind === 'pot' ? 'Potentiometer position' : 'Light level'}
        onChange={(e) => change({ value: +e.target.value }, 'slider')}
        onPointerUp={() => change({}, 'end')}
        onKeyUp={() => change({}, 'end')}
      />
      <output>{n}%</output>
    </label>
  )
}

export function Inspector({ part, reading, change, remove, rotate, copy, back, push, editPins }) {
  const c = components[part.kind],
    wire = part.kind === 'wire'
  return (
    <div className="bbInspector">
      <div className="bbSelected">
        <strong>
          {part.id} · {c.name}
        </strong>
        <button className="bbLeads" title="Edit lead positions" onClick={editPins}>
          {part.pins.map(endpointName).join(' → ')}
          <SlidersHorizontal size={13} />
        </button>
        <span className="spacer" />
        {!wire && <Tool icon={RotateCw} name="Rotate part" onClick={rotate} />}
        {part.pins.length >= 2 && (
          <Tool
            icon={ArrowLeftRight}
            name="Swap leads"
            onClick={() => change({ pins: [...part.pins].reverse() })}
          />
        )}
        {!wire && <Tool icon={Copy} name="Duplicate part" onClick={copy} />}
        <Tool icon={Trash2} name="Delete part" onClick={remove} />
        <Tool icon={X} name="Back to parts" onClick={back} />
      </div>
      <div className="bbProperties">
        {c.unit ? (
          <Numeric {...{ part, change, config: c }} />
        ) : c.color ? (
          <Colors {...{ part, change }} />
        ) : ['ldr', 'pot'].includes(part.kind) ? (
          <Variable {...{ part, change }} />
        ) : part.kind === 'switch' ? (
          <button
            className="bbBtn"
            role="switch"
            aria-checked={!!part.value}
            onClick={() => change({ value: 1 - part.value })}
          >
            {part.value ? 'Closed · On' : 'Open · Off'}
          </button>
        ) : part.kind === 'button' ? (
          <button
            className="bbBtn"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              push(part.id)
            }}
            onLostPointerCapture={() => push(null)}
            onKeyDown={(e) => {
              if ([' ', 'Enter'].includes(e.key)) push(part.id)
            }}
            onKeyUp={() => push(null)}
            onBlur={() => push(null)}
          >
            {part.value ? 'Pressed' : 'Press & hold'}
          </button>
        ) : (
          <span className="bbPolarity">A → K</span>
        )}
        <div className="bbMeter" title="Voltage drop and current magnitude">
          <b>{formatVoltage(reading?.voltage)}</b>
          <span>{formatCurrent(reading?.current)}</span>
        </div>
      </div>
    </div>
  )
}

export function PartTray({ tool, choose, drag }) {
  return (
    <div className="bbTray" aria-label="Breadboard parts" role="toolbar">
      {Object.entries(components).map(([kind, c]) => (
        <button
          key={kind}
          aria-label={c.name}
          aria-pressed={tool === kind}
          title={
            c.name + (kind === 'wire' ? ' · Connect two sockets' : ' · Tap or drag to the breadboard')
          }
          data-tool={kind}
          onClick={(e) => {
            if (e.detail === 0) choose(kind)
          }}
          onPointerDown={(e) => drag(e, kind)}
        >
          <Sample kind={kind} />
          <span>{c.short ?? c.name}</span>
        </button>
      ))}
    </div>
  )
}

function Leads({ part, tool, apply }) {
  const [kind, pick] = useState(part?.kind ?? tool ?? 'wire')
  const [first, setFirst] = useState(part?.pins[0] ?? '')
  const [last, setLast] = useState(part?.pins.at(-1) ?? '')
  const [error, setError] = useState('')
  const clean = (v) => v.trim().toUpperCase().replace(/−/g, '-')
  function submit(e) {
    e.preventDefault()
    const a = clean(first),
      b = clean(last)
    if (!Object.hasOwn(socket, a) || !Object.hasOwn(socket, b)) {
      setError('Enter the names of two sockets.')
      return
    }
    const pins = footprint(kind, a, b)
    if (!pins.length) {
      setError(
        kind === 'pot'
          ? 'Use evenly spaced sockets with a hole at the midpoint.'
          : 'Use two breadboard holes in a straight line.',
      )
      return
    }
    setError(apply(part ? { ...part, pins } : null, kind, pins) || '')
  }
  return (
    <form className="bbForm" onSubmit={submit}>
      <h2>{part ? 'Edit ' + part.id : 'Place by socket'}</h2>
      <p>
        Use A1 to J30 for the main rows. Rails use T+1 or T-1 at the top, B+1 or B-1 below. Jumpers can
        also reach the Blue Pill, including PB0, 3V3 and GND.
      </p>
      {!part && (
        <label>
          Part
          <select value={kind} onChange={(e) => pick(e.target.value)}>
            {Object.entries(components).map(([id, c]) => (
              <option key={id} value={id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {[
        [first, setFirst],
        [last, setLast],
      ].map(([v, set], i) => (
        <label key={i}>
          {i ? 'To' : 'From'} {components[kind].labels?.at(i ? -1 : 0)}
          <input
            list="bbSockets"
            autoComplete="off"
            autoCapitalize="characters"
            placeholder={i ? 'A5' : 'A1'}
            value={v}
            onChange={(e) => set(e.target.value)}
            maxLength={8}
            required
          />
        </label>
      ))}
      <datalist id="bbSockets">
        {sockets
          .filter((p) => !p.header || kind === 'wire')
          .map((p) => (
            <option key={p.id} value={p.id} />
          ))}
      </datalist>
      {kind === 'pot' && <p>The potentiometer wiper goes in the middle hole.</p>}
      {error && (
        <p className="bbError" role="alert">
          {error}
        </p>
      )}
      <button className="wide gold" type="submit">
        <Check size={17} />
        {part ? 'Apply changes' : 'Place part'}
      </button>
    </form>
  )
}

export function BreadDialog({
  page,
  close,
  blank,
  circuits,
  project,
  activate,
  bread,
  power,
  select,
  part,
  tool,
  apply,
  setPage,
  clear,
  load,
}) {
  const ref = useRef(),
    file = useRef()
  const [error, setError] = useState('')
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  useEffect(() => {
    ref.current.querySelector('.drawerBody').scrollTop = 0
  }, [page])
  const openProject = (p) => {
    close()
    activate(p)
  }
  return (
    <dialog
      className="drawer bbDrawer"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="drawerTop">
        <span>Breadboard</span>
        <button aria-label="Close" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="drawerBody">
        {page === 'examples' && (
          <>
            <h2>Build a circuit</h2>
            <p>
              Each project saves its own parts and C code in this browser. You can experiment here and
              return to your original project from the title menu.
            </p>
            <div className="items">
              <button onClick={() => openProject(blank)} className={blank === project ? 'selected' : ''}>
                <span className="num">
                  <Grid3X3 size={19} />
                </span>
                <span>
                  My breadboard<small>Your own workspace, starting with an empty board.</small>
                </span>
                <ChevronRight size={17} />
              </button>
            </div>
            <h3>Examples with code</h3>
            <div className="items">
              {circuits.map((p, i) => (
                <button
                  key={p.id}
                  onClick={() => openProject(p)}
                  className={p === project ? 'selected' : ''}
                >
                  <span className="num">{i + 1}</span>
                  <span>
                    {p.title}
                    <small>{p.example.description}</small>
                  </span>
                  <ChevronRight size={17} />
                </button>
              ))}
            </div>
            {project.example && (
              <button className="wide space" onClick={() => setPage('guide')}>
                <BookOpen size={16} />
                Experiment guide
              </button>
            )}
          </>
        )}
        {page === 'guide' && (
          <>
            <h2>{project.example?.name ?? 'Breadboard basics'}</h2>
            {project.example && (
              <>
                <p>{project.example.description} Choose Run to start the program.</p>
                <ol>
                  {project.example.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
                <button
                  className="wide"
                  onClick={() => {
                    load(project.example.parts)
                    close()
                  }}
                >
                  Restore example wiring
                </button>
              </>
            )}
            {!project.example && (
              <>
                <h3>Light an LED without code</h3>
                <p>
                  On an empty board, drop a 330 Ω resistor at C7 and a red LED at E11. Wire 3V3 to A7 and
                  GND to A13. The LED should light. Try changing the resistor to 1 kΩ and watch the
                  brightness and current change.
                </p>
              </>
            )}
            <h3>Where electricity flows</h3>
            <p>
              Each numbered column has two separate groups of five connected holes, A–E and F–J. The
              center gap separates them. Each long red or blue rail is a separate strip. Use a jumper to
              power a rail from 3V3 or GND.
            </p>
            <p>
              Hover over a hole or use the probe to highlight connected points. Place an LED with its
              anode (A) toward a positive source and its cathode (K) toward ground. Include a series
              resistor such as 330 Ω.
            </p>
            <h3>Build and edit</h3>
            <ol>
              <li>
                Pick a part and tap a free hole, or drag the part from the tray. Drag across two holes
                for a custom lead span.
              </li>
              <li>
                To add a jumper, tap two sockets or drag from one to the other. The Blue Pill headers
                accept jumpers.
              </li>
              <li>
                Tap a part to change its value or color. Drag its body to move it. Select it first to
                drag an individual lead. Press a button or flip a switch directly.
              </li>
              <li>
                Drag empty space to pan. Zoom in for precision. Escape cancels a placement. Delete
                removes a selected part. Use Place by socket for keyboard entry.
              </li>
            </ol>
            <h3>What the model includes</h3>
            <p>
              3V3, 5V and GND are available before you run C. While running, the solver exchanges sampled
              GPIO and ADC values with the STM32. Pause freezes capacitor time. PWM uses its average
              voltage. The plotter tracks ADC inputs and the first LED.
            </p>
            <p>
              Sensor wiring is saved separately and inactive here. This learning model approximates
              voltages, current and capacitor charging. It cannot certify hardware safety or capture fast
              switching. Keep real 3.3 V inputs away from 5 V and disconnect power before wiring.
            </p>
            <button className="wide" onClick={() => setPage('place')}>
              <Plus size={16} />
              Place by socket
            </button>
          </>
        )}
        {page === 'place' && <Leads part={null} tool={tool} apply={apply} />}
        {page === 'pins' && <Leads part={part} apply={apply} />}
        {page === 'options' && (
          <>
            <h2>Circuit tools</h2>
            <div className="items bbCommands">
              <button onClick={() => setPage('place')}>
                <Plus size={18} />
                Place by socket
              </button>
              <button onClick={() => setPage('guide')}>
                <BookOpen size={18} />
                Breadboard guide
              </button>
              <button
                onClick={() =>
                  download(
                    'PinLab-circuit.json',
                    JSON.stringify({ format: 'PinLab/1', parts: bread.parts }, null, 2),
                  )
                }
              >
                <Download size={18} />
                Save circuit file
              </button>
              <button onClick={() => file.current.click()}>
                <Upload size={18} />
                Open circuit file
              </button>
              <input
                ref={file}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={async (e) => {
                  const f = e.target.files[0]
                  e.target.value = ''
                  if (!f) return
                  try {
                    if (f.size > 100000) throw Error('Choose a circuit file smaller than 100 KB.')
                    load(readCircuit(await f.text()))
                    close()
                  } catch (err) {
                    setError(err instanceof SyntaxError ? 'The file is not valid JSON.' : err.message)
                  }
                }}
              />
              <button
                onClick={() => {
                  bread.discharge()
                  close()
                }}
                disabled={!bread.parts.some((p) => p.kind === 'capacitor')}
              >
                <ZapOff size={18} />
                Discharge capacitors
              </button>
              <button onClick={clear} disabled={!bread.parts.length}>
                <Trash2 size={18} />
                Clear breadboard
              </button>
            </div>
            {error && (
              <p role="alert" className="bbError">
                {error}
              </p>
            )}
            <p>
              Circuit files contain component values and connections. Download C code separately from the
              editor. Undo can restore the previous layout after opening a file or clearing the board.
            </p>
            {!!power.warnings.length && (
              <>
                <h3>Check your wiring</h3>
                {power.warnings.map((w) => (
                  <p className="bbError" key={w}>
                    <TriangleAlert size={16} /> {w}
                  </p>
                ))}
              </>
            )}
            <h3>Parts and connections · {bread.parts.length}</h3>
            {!bread.parts.length && <p>Pick a part from the tray to start.</p>}
            <div className="items">
              {bread.parts.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    select(p)
                    close()
                  }}
                >
                  <Sample kind={p.kind} part={p} />
                  <span>
                    {p.id} · {partLabel(p)}
                    <small>{p.pins.map(endpointName).join(' → ')}</small>
                  </span>
                  <code>{formatCurrent(power.readings[p.id]?.current)}</code>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}
