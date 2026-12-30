import React, { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  ChevronRight,
  X,
  Check,
  ChevronLeft,
  ArrowRight,
  Lightbulb,
  Play,
  Cpu,
  Plus,
  Trash2,
  RotateCcw,
  ExternalLink,
  Cable,
  Undo2,
  Unplug,
  CircleCheck,
  CircleAlert,
} from 'lucide-react'
import { Sensors } from './SensorLibrary'
import { lessons } from './lessons'
import { ReviewDeck } from './Review.jsx'
import { reviewFor } from './review'
import { cLessons } from './cLessons.js'
import { catalog, adc, volts } from './hardware'
import { topPins, bottomPins } from './BluePill'
import './wire-guide.css'

function LessonList({ project, done, go }) {
  const [review, setReview] = useState(false)
  const [query, setQuery] = useState('')
  const [path, setPath] = useState(
    project.id.startsWith('c-')
      ? 'c'
      : project.id.startsWith('hal-') || project.projectType
        ? 'hal'
        : 'fundamentals',
  )
  const track =
    path === 'c' ? cLessons : lessons.filter((l) => l.id.startsWith('hal-') === (path === 'hal'))
  if (review) return <ReviewDeck go={go} exit={() => setReview(false)} />
  const key = query.toLowerCase().trim()
  const matches = key
    ? track.filter((l) =>
        [
          l.title,
          l.topic,
          l.description,
          l.concept,
          l.challenge,
          l.source,
          ...(path === 'c' ? [reviewFor(l.id).question, reviewFor(l.id).answer] : []),
        ]
          .join(' ')
          .toLowerCase()
          .includes(key),
      )
    : track
  const complete = track.filter((l) => done.includes(l.id)).length
  return (
    <>
      <h2>Learn STM32</h2>
      <div className="paths">
        {[
          ['c', 'C basics'],
          ['fundamentals', 'Fundamentals'],
          ['hal', 'STM32 HAL'],
        ].map(([value, label]) => (
          <button
            key={label}
            aria-pressed={path === value}
            onClick={() => {
              setPath(value)
              setQuery('')
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <p>
        {path === 'c'
          ? 'No coding experience required. Learn to read and write C one small program at a time. Complete a coding challenge and a quiz in each lesson. Try Debug to fix a separate program.'
          : path === 'hal'
            ? 'Use ST’s drivers to read sensors and move data with DMA. Export the same main.c and build it for a Blue Pill with Arm GCC.'
            : 'Start with a blinking LED and work up to interrupts and Thumb assembly. These programs use the simulator’s lab.h helpers.'}
      </p>
      <div className="progressLabel">
        {complete} of {track.length} complete
      </div>
      <div className="track">
        <span style={{ width: (100 * complete) / track.length + '%' }} />
      </div>
      <div className="learnSearch">
        <input
          aria-label="Search lessons"
          placeholder="Search lessons and code"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {path === 'c' && (
          <button className="compact" onClick={() => setReview(true)}>
            <BookOpen size={14} /> Flashcards
          </button>
        )}
      </div>
      {!matches.length && <p>No match in this track. Try a shorter search.</p>}
      <div className="items">
        {matches.map((l) => (
          <button key={l.id} onClick={() => go(l)} className={project.id === l.id ? 'selected' : ''}>
            <span className={'num ' + (done.includes(l.id) ? 'done' : '')}>
              {done.includes(l.id) ? (
                <Check size={18} />
              ) : (
                String(path === 'c' ? 'C' + (track.indexOf(l) + 1) : lessons.indexOf(l) + 1).padStart(
                  2,
                  '0',
                )
              )}
            </span>
            <span>
              {l.title}
              <small>
                {l.topic} · {l.minutes} min
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    </>
  )
}

function Guide({ lesson, project, go, select, finish, done, close }) {
  const [picked, setPicked] = useState(null)
  const idx = lessons.indexOf(lesson),
    isActive = lesson.id === project.id
  const correct = picked === lesson.answer
  return (
    <>
      <div className="eyebrow">
        Lesson {idx + 1} / {lessons.length} · {lesson.topic} · {lesson.minutes} min
      </div>
      <h2>{lesson.title}</h2>
      <p>{lesson.description}</p>
      {isActive ? (
        <button className="wide gold" onClick={close}>
          Back to simulator <ArrowRight size={16} />
        </button>
      ) : (
        <button className="wide gold" onClick={() => select(lesson)}>
          <Play size={15} />
          Open lesson in simulator
        </button>
      )}
      <h3>Try it</h3>
      <ol>
        {lesson.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <div className="challenge">
        <strong>
          <Lightbulb size={17} />
          Challenge
        </strong>
        <p>{lesson.challenge}</p>
        <details>
          <summary>Show hint</summary>
          <p>{lesson.hint}</p>
        </details>
      </div>
      <h3>Check your understanding</h3>
      <p>{lesson.question}</p>
      {lesson.choices.map((text, i) => (
        <button
          key={i}
          className={'choice ' + (i === picked ? (correct ? 'right' : 'wrong') : '')}
          onClick={() => {
            setPicked(i)
            if (i === lesson.answer) finish(lesson.id)
          }}
        >
          {text}
          {i === picked && (correct ? <Check size={16} /> : <X size={16} />)}
        </button>
      ))}
      {picked !== null && (
        <p>{correct ? 'Correct! ' + lesson.explanation : 'Try again. ' + lesson.hint}</p>
      )}
      {(correct || done.includes(lesson.id)) && (
        <button className="wide gold space" onClick={() => go(lessons[idx + 1] || null)}>
          {idx === lessons.length - 1 ? 'All lessons' : 'Next lesson'}
          <ArrowRight size={16} />
        </button>
      )}
    </>
  )
}

const descriptions = {
  tmp102: { PB6: 'I²C1 · SCL', PB7: 'I²C1 · SDA' },
  mcp3008: {
    PA4: 'Chip select · active low',
    PA5: 'SPI1 · SCK',
    PA6: 'SPI1 · MISO',
    PA7: 'SPI1 · MOSI',
  },
  distance: { PB6: 'HC-SR04 trigger', PB7: 'HC-SR04 echo · level shifted' },
}
function snippet(s, hal) {
  if (s.kind === 'tmp102')
    return 'uint8_t data[2];\nHAL_I2C_Mem_Read(&bus, 0x48 << 1, 0,\n    I2C_MEMADD_SIZE_8BIT, data, 2, 100);'
  if (s.kind === 'mcp3008')
    return 'uint8_t tx[] = {1, 0x80, 0}, rx[3];\nHAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_RESET);\nHAL_SPI_TransmitReceive(&spi, tx, rx, 3, 100);\nHAL_GPIO_WritePin(GPIOA, GPIO_PIN_4, GPIO_PIN_SET);'
  if (s.kind === 'distance')
    return hal
      ? '// Pulse PB6 for 10 µs.\n// Measure PB7 HIGH time in µs and divide by 58.'
      : 'int cm = distanceCm();'
  if (catalog[s.kind].pin === 'PA0')
    return hal
      ? '// After setting the channel to ' +
          s.pin +
          ':\nHAL_ADC_Start(&adc);\nHAL_ADC_PollForConversion(&adc, 100);\nuint32_t raw = HAL_ADC_GetValue(&adc);'
      : 'int raw = analogRead(' + s.pin + ');'
  return hal
    ? 'HAL_GPIO_ReadPin(GPIO' + s.pin[1] + ', GPIO_PIN_' + s.pin.slice(2) + ');'
    : 'pinMode(' + s.pin + ', INPUT);\nint state = digitalRead(' + s.pin + ');'
}
function headerName(side) {
  return side === 'right' ? 'Top / right header' : 'Bottom / left header'
}

// Several header contacts share one supply rail. Keep their socket IDs distinct
// in the controls, while showing the physical label printed on the board.
function pinLabel(pins, id) {
  const pin = pins.find((p) => p.id === id)
  if (!pin) return id || 'Disconnected'
  const same = pins.filter((p) => p.name === pin.name)
  return same.length === 1 ? pin.name : pin.name + ' · ' + (same.indexOf(pin) + 1)
}

function EditWiring({ open }) {
  return (
    <button className="wide editWiring" onClick={() => open('wiring')}>
      <Cable size={16} /> Edit wiring
    </button>
  )
}

function Inspect({ i, sensors, go, update, close, hal, wiring, open }) {
  const original = sensors[i]
  const manual = wiring?.manual
  const device = manual && wiring.devices.find((d) => d.kind === original.kind)
  const ready = !manual || device?.ready
  const s = device?.ready ? { ...original, pin: device.pin } : original
  const c = catalog[s.kind]
  return (
    <>
      <h2>{c.name}</h2>
      <p>{c.detail}</p>
      {manual && (
        <div className="wireState" data-ready={!!ready}>
          {ready ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
          {ready ? 'Manual wiring complete' : device?.issue || 'Check the manual connections.'}
        </div>
      )}
      <dl>
        {manual ? (
          device?.terminals.map((terminal) => (
            <React.Fragment key={terminal.label}>
              <dt>{terminal.label}</dt>
              <dd className={terminal.error ? 'wireProblem' : ''}>
                {pinLabel(wiring.pins, terminal.id)}
              </dd>
            </React.Fragment>
          ))
        ) : (
          <>
            <dt>Input</dt>
            <dd>{s.pin}</dd>
          </>
        )}
        <dt>{c.control}</dt>
        <dd>{c.unit ? s.value + c.unit : s.value ? 'HIGH' : 'LOW'}</dd>
        {ready && c.pin === 'PA0' && (
          <>
            <dt>Voltage</dt>
            <dd>{volts(s).toFixed(3)} V</dd>
            <dt>ADC code</dt>
            <dd>{adc(s)} / 4095</dd>
          </>
        )}
        {!manual &&
          Object.entries(descriptions[s.kind] || {}).map(([pin, desc]) => (
            <React.Fragment key={pin}>
              <dt>{pin}</dt>
              <dd>{desc}</dd>
            </React.Fragment>
          ))}
        {ready && s.kind === 'tmp102' && (
          <>
            <dt>Normal-mode word</dt>
            <dd>
              0x{((Math.round(s.value * 16) << 4) & 0xffff).toString(16).padStart(4, '0').toUpperCase()}
            </dd>
          </>
        )}
        {ready && s.kind === 'mcp3008' && (
          <>
            <dt>CH0 input</dt>
            <dd>≈ {((3.3 * s.value) / 1023).toFixed(3)} V</dd>
          </>
        )}
      </dl>
      {manual && <EditWiring open={open} />}
      {s.kind === 'tmp102' && (
        <p>
          Connect ADD0 to GND. Pull SCL and SDA up to 3.3 V. HAL expects the address shifted left by one.
        </p>
      )}
      {s.kind === 'mcp3008' && (
        <p>
          Use a 3.3 V supply and reference, with a potentiometer wiper connected to CH0. Drive PA4 low
          for the full three-byte frame.
        </p>
      )}
      {ready && <code className="snippet">{snippet(s, hal)}</code>}
      <button className="wide gold" onClick={() => go(lessons.find((l) => l.id === c.lesson))}>
        <BookOpen size={16} />
        View example lesson
      </button>
      <button
        className="wide space"
        onClick={() => {
          update(sensors.filter((_, k) => k !== i))
          close()
        }}
      >
        <Trash2 size={16} />
        Disconnect sensor
      </button>
    </>
  )
}

const known = {
  PC13: 'Green onboard LED · active low',
  PB0: 'Red LED and 330 Ω resistor · TIM3 CH3',
  PA0: 'ADC1 channel 0',
  PA3: 'ADC1 channel 3',
  PA1: 'Button input',
  PA2: 'PIR input',
  PB6: 'I²C1 SCL or HC-SR04 trigger',
  PB7: 'I²C1 SDA or HC-SR04 echo',
  PA4: 'SPI1 · chip select',
  PA5: 'SPI1 · SCK',
  PA6: 'SPI1 · MISO',
  PA7: 'SPI1 · MOSI',
  PA9: 'USART1 TX',
  PA10: 'USART1 RX',
  GND: 'Common ground',
  '3V3': '3.3 V rail',
  '5V': '5 V supply',
  VBAT: 'Backup supply',
  RST: 'Reset',
  PA14: 'SWCLK · Debug clock',
  PA13: 'SWDIO · Debug data',
}
const manualFunctions = {
  PB0: 'GPIO · ADC1 channel 8 · TIM3 channel 3',
  PB1: 'GPIO · ADC1 channel 9',
  PA4: 'GPIO · ADC1 channel 4 · SPI1 chip select',
  PA5: 'GPIO · ADC1 channel 5 · SPI1 SCK',
  PA6: 'GPIO · ADC1 channel 6 · SPI1 MISO',
  PA7: 'GPIO · ADC1 channel 7 · SPI1 MOSI',
  PA1: 'GPIO · ADC1 channel 1',
  PA2: 'GPIO · ADC1 channel 2',
  PB6: 'GPIO · I²C1 SCL',
  PB7: 'GPIO · I²C1 SDA',
}
function Pin({ pin, sensors, frame, hal, wiring, open }) {
  const manual = wiring?.manual
  const contacts = manual
    ? wiring.devices.flatMap((device) =>
        device.terminals
          .filter((t) => wiring.pins.some((p) => p.id === t.id && p.name === pin))
          .map((terminal) => ({ device, terminal })),
      )
    : []
  const active = contacts.find(({ device }) => device.ready)?.device
  const signal = /^P[ABC]\d+$/.test(pin)
  const sensor = manual
    ? signal && active && sensors.find((s) => s.kind === active.kind)
    : sensors.find((s) => s.pin === pin || Object.hasOwn(descriptions[s.kind] || {}, pin))
  const c = catalog[sensor?.kind]
  const externalLed = manual ? signal && active?.kind === 'led' : pin === 'PB0'
  const output = pin === 'PC13' || externalLed
  const level = frame?.pins?.[pin]
  return (
    <>
      <h2>{pin}</h2>
      <p>
        {descriptions[sensor?.kind]?.[pin] ||
          (manual && manualFunctions[pin]) ||
          known[pin] ||
          (/P[AB]\d+/.test(pin) ? 'General-purpose input / output' : 'Board header')}
      </p>
      {manual && (
        <>
          <h3>Manual connections</h3>
          {contacts.length ? (
            <ul className="pinWires">
              {contacts.map(({ device, terminal }) => (
                <li key={device.kind + '-' + terminal.label}>
                  <strong>
                    {device.name} · {terminal.label}
                  </strong>
                  <code>{pinLabel(wiring.pins, terminal.id)}</code>
                  {!device.ready && <small>{terminal.error || device.issue || 'Check wiring'}</small>}
                </li>
              ))}
            </ul>
          ) : (
            <p>No external wire on this pin.</p>
          )}
          <EditWiring open={open} />
        </>
      )}
      <dl>
        {!manual && c && (
          <>
            <dt>Sensor</dt>
            <dd>{c.name}</dd>
          </>
        )}
        {sensor && c.pin === 'PA0' ? (
          <>
            <dt>Voltage</dt>
            <dd>{volts(sensor).toFixed(3)} V</dd>
            <dt>ADC</dt>
            <dd>{adc(sensor)} / 4095</dd>
          </>
        ) : (
          level != null && (
            <>
              <dt>Logic level</dt>
              <dd>{level ? 'HIGH' : 'LOW'}</dd>
            </>
          )
        )}
        {pin === 'PB0' && frame?.duty != null && (
          <>
            <dt>PWM duty</dt>
            <dd>{frame.duty}%</dd>
            <dt>Frequency</dt>
            <dd>{frame.pwmHz} Hz</dd>
          </>
        )}
      </dl>
      {level != null &&
        signal &&
        pin !== 'PA13' &&
        pin !== 'PA14' &&
        (!manual || contacts.every(({ device }) => device.ready)) && (
          <code className="snippet">
            {sensor
              ? snippet(manual ? { ...sensor, pin: active.pin } : sensor, hal)
              : hal
                ? output
                  ? 'HAL_GPIO_TogglePin(GPIO' + pin[1] + ', GPIO_PIN_' + pin.slice(2) + ');'
                  : 'HAL_GPIO_ReadPin(GPIO' + pin[1] + ', GPIO_PIN_' + pin.slice(2) + ');'
                : output
                  ? 'pinMode(' +
                    pin +
                    ', OUTPUT);\ndigitalWrite(' +
                    pin +
                    ', ' +
                    (externalLed ? 'HIGH' : 'LOW') +
                    ');'
                  : 'digitalRead(' + pin + ');'}
          </code>
        )}
    </>
  )
}

function BoardInfo({ selectPin, frame }) {
  return (
    <>
      <h2>STM32 Blue Pill</h2>
      <p>
        STM32F103C8T6 with a 32-bit ARM Cortex-M3 core. Select a header pin to inspect its function and
        state.
      </p>
      <dl>
        {[
          ['Flash', '64 KiB'],
          ['SRAM', '20 KiB'],
          ['Clock', (frame?.clockHz || 8000000) / 1000000 + ' MHz HCLK'],
          ['Logic', '3.3 V'],
          ['Instruction set', 'Thumb / Thumb-2'],
        ].map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </React.Fragment>
        ))}
      </dl>
      <h3>Header pins</h3>
      <div className="pinmap">
        {bottomPins.map((pin, i) => (
          <React.Fragment key={i}>
            {[pin, topPins[i]].map((p, j) => (
              <button key={j} onClick={() => selectPin(p)}>
                <span>{p}</span>
                <small>
                  {['GND', '3V3', 'VBAT', '5V', 'RST'].includes(p)
                    ? '—'
                    : frame?.pins?.[p] === 1
                      ? 'HIGH'
                      : frame?.pins?.[p] === 0
                        ? 'LOW'
                        : '—'}
                </small>
              </button>
            ))}
          </React.Fragment>
        ))}
      </div>
      <p>
        Digital levels are sampled at the current simulation time. Select an analog input for voltage and
        ADC values.
      </p>
    </>
  )
}
function ManualWiring({ wiring }) {
  const { devices, pins, connect } = wiring
  const ready = devices.filter((d) => d.ready).length
  const terminals = devices.flatMap((d) => d.terminals)
  const wired = terminals.filter((t) => t.id).length
  const choices = ['right', 'left'].map((side) => (
    <optgroup key={side} label={headerName(side)}>
      {pins
        .filter((p) => p.side === side)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {pinLabel(pins, p.id)}
          </option>
        ))}
    </optgroup>
  ))
  return (
    <section className="wireGuide" aria-label="Manual connections">
      <p>
        Choose a board pin below or select a suggested pin to use it. On the circuit, click a terminal
        and a pin, or drag a wire between them.
      </p>
      <div className="wireTools">
        <button className="compact" onClick={wiring.auto}>
          <Cable size={15} /> Auto-connect all
        </button>
        <button className="compact" onClick={wiring.undo} disabled={!wiring.canUndo}>
          <Undo2 size={15} /> Undo
        </button>
        <button className="compact wireClear" onClick={wiring.clear} disabled={!wired}>
          <Unplug size={15} /> Remove all wires
        </button>
      </div>
      <div className="wireCount" role="status" aria-atomic="true">
        <strong>
          {ready} of {devices.length} ready
        </strong>
        <span>
          {wired} of {terminals.length} wired
        </span>
      </div>
      {devices.map((d) => (
        <section key={d.kind} className="wireDevice" aria-labelledby={'device-' + d.kind}>
          <div className="wireHeading">
            <h3 id={'device-' + d.kind}>{d.name}</h3>
            <span className="wireState" data-ready={d.ready}>
              {d.ready ? <CircleCheck size={14} /> : <CircleAlert size={14} />}
              {d.ready ? 'Ready' : 'Check wiring'}
            </span>
          </div>
          <div className="wireRow wireLabels" aria-hidden="true">
            <span>Terminal</span>
            <span>Board pin</span>
            <span>Suggested</span>
          </div>
          {d.terminals.map((t, i) => {
            const id = 'lead-' + d.kind + '-' + i
            const target = pins.find((p) => p.id === t.expected)
            const name = d.name + ' ' + t.label
            const wrong = !!t.id && !!t.error
            return (
              <div className="wireRow" key={t.label}>
                <label htmlFor={id}>{t.label}</label>
                <select
                  id={id}
                  aria-label={name}
                  aria-invalid={!!t.error}
                  aria-describedby={id + '-target' + (t.error ? ' ' + id + '-error' : '')}
                  value={t.id}
                  onChange={(e) => connect(d.kind, t.label, e.target.value)}
                >
                  <option value="">Disconnected</option>
                  {choices}
                </select>
                <button
                  className="wireTarget"
                  id={id + '-target'}
                  aria-label={'Use ' + pinLabel(pins, t.expected) + ' for ' + name}
                  title={'Connect to ' + pinLabel(pins, t.expected)}
                  disabled={t.expected === t.id}
                  onClick={() => connect(d.kind, t.label, t.expected)}
                >
                  {target?.name || t.expected}
                </button>
                {t.error && (
                  <span className="wireIssue" data-wrong={wrong} id={id + '-error'}>
                    <CircleAlert size={13} /> {t.error}
                  </span>
                )}
              </div>
            )
          })}
          {d.issue && !d.terminals.some((t) => t.error) && <p className="wireProblem">{d.issue}</p>}
        </section>
      ))}
      <p className="wireTip">
        GND sockets share one ground. Both 3V3 sockets supply 3.3 V. If you move a signal to another pin,
        change the pin in your program too. Ready means the part has compatible connections. Your program
        still needs to configure the pins. PA9 and PA10 are also used by USART1.
      </p>
    </section>
  )
}

function Wiring({ sensors, selectPin, open, wiring }) {
  const manual = wiring?.manual
  return (
    <>
      <h2>Circuit wiring</h2>
      {wiring && (
        <div className="paths" role="group" aria-label="Wiring mode">
          <button aria-pressed={!manual} onClick={() => manual && wiring.toggle()}>
            Automatic
          </button>
          <button aria-pressed={manual} onClick={() => !manual && wiring.toggle()}>
            Manual
          </button>
        </div>
      )}
      {manual ? (
        <ManualWiring wiring={wiring} />
      ) : (
        <p>
          PinLab connects each part for you. Drag sensors or the LED to move them, or select a board pin
          to inspect it. To practice, choose Manual and remove the wires you want to rebuild.
        </p>
      )}
      <div className="items">
        {!manual &&
          sensors.map((s) => (
            <button key={s.pin} onClick={() => selectPin(s.pin.split(/[ –]/)[0])}>
              <span>
                {catalog[s.kind].name}
                <small>
                  {s.kind === 'tmp102'
                    ? 'SCL · SDA · 3.3 V pull-ups'
                    : s.kind === 'mcp3008'
                      ? 'CS · SCK · MISO · MOSI'
                      : s.kind === 'distance'
                        ? '5 V · GND · echo divider'
                        : '3V3 · GND'}
                </small>
              </span>
              <code>{s.pin}</code>
              <ChevronRight size={15} />
            </button>
          ))}
        {[
          ['Red LED', 'PB0', '330 Ω in series to GND'],
          ['Onboard LED', 'PC13', 'Active low'],
          ['USART1', 'PA9', 'TX · RX on PA10'],
        ]
          .filter(([, pin]) => !manual || pin !== 'PB0')
          .map(([name, pin, desc]) => (
            <button key={pin} onClick={() => selectPin(pin)}>
              <span>
                {name}
                <small>{desc}</small>
              </span>
              <code>{pin}</code>
              <ChevronRight size={15} />
            </button>
          ))}
      </div>
      <button className="wide space" onClick={() => open('sensors')}>
        <Plus size={16} />
        Add sensor
      </button>
      <button className="wide space" onClick={() => open('board')}>
        <Cpu size={16} />
        Full pinout
      </button>
      <h3>On a physical board</h3>
      <p>
        Connect the red LED anode (A) to a GPIO through a 330 Ω resistor and the cathode (K) to ground.
        Use a resistor divider or level shifter to bring a real HC-SR04 echo from 5 V down to 3.3 V. The
        simulator checks logical connections only.
      </p>
      {sensors.some((s) => s.kind === 'tmp102') && (
        <p>Pull SCL and SDA up to 3.3 V. Connect ADD0 to ground for address 0x48.</p>
      )}
    </>
  )
}
const groups = [
  [
    'Set up a pin',
    'pinMode(PB0, OUTPUT);\npinMode(PA1, INPUT);',
    'Select a direction and enable the GPIO clock. INPUT_PULLUP, INPUT_PULLDOWN, INPUT_ANALOG and OUTPUT_AF are also available.',
  ],
  [
    'Digital I/O',
    'digitalWrite(PB0, HIGH);\nint pressed = digitalRead(PA1);',
    'HIGH is 1, LOW is 0. PB0 drives the external LED. Write LOW to PC13 to light the onboard LED.',
  ],
  [
    'Analog I/O and PWM',
    'int raw = analogRead(PA0);\npwmWrite(PB0, raw * 100 / 4095);',
    'Auto uses PA0 and PA3. Manual supports ADC1 on PA0–PA7 and PB0–PB1. Codes from 0 to 4095 span 0 to 3.3 V. PB0 supports pulse-width modulation with a duty cycle of 0 to 100%.',
  ],
  [
    'Time and distance',
    'uint32_t t = millis();\ndelay(100);\ndelayUs(10);\nint cm = distanceCm();',
    'millis() and micros() count simulated time. Delays block main. The HC-SR04 helper uses PB6 and PB7, and returns −1 on timeout.',
  ],
  [
    'Serial I/O',
    'serialBegin(115200);\nserialPrint("ADC = ");\nserialPrintInt(analogRead(PA0));\nserialWrite(\'\\n\');\nint byte = serialRead();',
    'USART1 uses PA9 and PA10. serialRead returns −1 while the input queue is empty. The serial monitor sends a newline after your text.',
  ],
  [
    'Registers',
    'RCC->APB2ENR |= RCC_APB2ENR_IOPBEN;\nGPIOB->CRL = (GPIOB->CRL & ~15u) | 2u;\nGPIOB->BSRR = 1u;',
    'Configure PB0 as a push-pull output and drive it high. See lab.h for the register structures and the GPIO lesson for a walkthrough.',
  ],
]
const halGroups = [
  [
    'Start with HAL',
    '#include "stm32f1xx_hal.h"\n\nint main(void) {\n    HAL_Init();\n    for (;;) HAL_Delay(100);\n}',
    'The startup file supplies the vector table, initializes RAM, synchronizes the 8 MHz HSI clock and provides SysTick_Handler. If you replace it, call HAL_IncTick every millisecond.',
  ],
  [
    'GPIO output',
    '__HAL_RCC_GPIOB_CLK_ENABLE();\nGPIO_InitTypeDef led = {0};\nled.Pin = GPIO_PIN_0;\nled.Mode = GPIO_MODE_OUTPUT_PP;\nled.Speed = GPIO_SPEED_FREQ_LOW;\nHAL_GPIO_Init(GPIOB, &led);\nHAL_GPIO_TogglePin(GPIOB, GPIO_PIN_0);',
    'Enable the port clock before configuring a pin. The external LED on PB0 is active high. The onboard LED on PC13 is active low.',
  ],
  [
    'I²C1 · TMP102',
    snippet({ kind: 'tmp102' }, true),
    'Initialize PB6 and PB7 for alternate-function open drain with external pull-ups. Use 100 kHz in the example. In Bus trace look for 0x48 W 00 followed by 0x48 R 16 80 at 22.5 °C.',
  ],
  [
    'SPI1 · MCP3008',
    snippet({ kind: 'mcp3008' }, true),
    'Set the SPI handle for 8-bit, MSB-first, mode 0 transfers with software chip select. MISO returns the 10-bit CH0 code split across the final two bytes.',
  ],
  [
    'DMA1 · memory copy',
    'HAL_DMA_Start(&copy, (uint32_t)src,\n    (uint32_t)dst, 4);\nHAL_DMA_PollForTransfer(&copy,\n    HAL_DMA_FULL_TRANSFER, 100);',
    'Enable the DMA1 clock and use HAL_DMA_Init with incrementing addresses and equal word widths. The transfer length counts items. Four words occupy 16 bytes.',
  ],
  [
    'DMA1 · interrupts',
    '__HAL_LINKDMA(&uart, hdmatx, tx_dma);\nHAL_UART_Transmit_DMA(&uart, data, len);',
    'USART1 TX uses channel 4. Enable both DMA1_Channel4_IRQn and USART1_IRQn. Call HAL_DMA_IRQHandler and HAL_UART_IRQHandler in the matching handlers. Keep the buffer alive until HAL_UART_TxCpltCallback. ADC1 uses channel 1.',
  ],
  [
    'I²C1 · DMA receive',
    '__HAL_LINKDMA(&bus, hdmarx, rx_dma);\nHAL_I2C_Mem_Read_DMA(&bus, 0x48u << 1, 0,\n    I2C_MEMADD_SIZE_8BIT, data, 2);',
    'Use DMA1 channel 7 for receive. Handle its IRQ with HAL_DMA_IRQHandler. Read both bytes after HAL_I2C_MemRxCpltCallback. Keep the buffer alive until then. For memory writes, use channel 6 and the I2C1 event IRQ.',
  ],
  [
    'SPI1 · DMA exchange',
    '__HAL_LINKDMA(&spi, hdmarx, rx_dma);\n__HAL_LINKDMA(&spi, hdmatx, tx_dma);\nHAL_SPI_TransmitReceive_DMA(&spi, tx, rx, 3);',
    'Use channels 2 and 3 for receive and transmit respectively. Enable both DMA channel interrupts. Keep PA4 low until HAL_SPI_TxRxCpltCallback signals completion or the transfer fails. Lesson 23 includes the full setup.',
  ],
]
function Reference({ open, hal }) {
  return (
    <>
      <h2>Programming guide</h2>
      <p>
        For a first program, open Lessons and choose C basics. Click each explanation to highlight the
        matching line, then complete Practice and Quiz. The editor compiles freestanding C for Cortex-M3.
        Include <code>"stm32f1xx_hal.h"</code> for ST’s HAL v1.1.10 or <code>"lab.h"</code> for the
        introductory simulator helpers. Use one header family per project.
      </p>
      <button className="wide" onClick={() => open('board')}>
        <Cpu size={17} />
        Board and pinout
      </button>
      <h3>Debug a program</h3>
      <ol>
        <li>Click a line number in main.c to toggle a breakpoint. Choose an executable statement.</li>
        <li>
          Run the code. The debugger pauses before the statement. Registers shows the next instruction.
        </li>
        <li>
          Use Step to execute one Thumb instruction, or Resume to continue. Editing main.c stops the
          current run. Press Ctrl / ⌘ + Enter to build and run.
        </li>
      </ol>
      {(hal ? [halGroups, groups] : [groups, halGroups]).map((list) => (
        <React.Fragment key={list === halGroups ? 'hal' : 'lab'}>
          <h3>{list === halGroups ? 'STM32 HAL' : 'lab.h functions'}</h3>
          {list.map(([name, code, detail]) => (
            <details className="ref" key={name}>
              <summary>{name}</summary>
              <code className="snippet">{code}</code>
              <p>{detail}</p>
            </details>
          ))}
        </React.Fragment>
      ))}
      <h3>Build for a physical Blue Pill</h3>
      <ol>
        <li>
          Use Cube tools to inspect an .ioc, import an existing project ZIP or run the exact ELF, HEX or
          BIN from a board build. For a new project, open an STM32 HAL lesson. Choose <b>HAL drivers</b>{' '}
          to read ST’s headers and C implementations.
        </li>
        <li>
          Choose <b>Export project</b> and extract the ZIP. Your current editor contents are saved as
          Core/Src/main.c with the ST drivers, startup and linker script.
        </li>
        <li>
          Read CUBEIDE.md to import the Makefile project into CubeIDE. Under Cube tools, select Flash to
          download the current firmware with local programming instructions. Verify your exact MCU and
          board before using the build on hardware.
        </li>
      </ol>
      <h3>Simulation limits</h3>
      <p>
        The chip model covers GPIO, ADC1, USART1, TIM3 PWM, SysTick, I²C1 with TMP102, SPI1 with MCP3008
        CH0, and DMA1 transfers for the supported peripherals. The Bus trace tab records each transfer at
        the transaction level.
      </p>
      <p>
        Timing and input signals are idealized. USB, full interrupt routing, electrical faults and other
        peripherals are outside the model. The lab.h examples depend on simulator services. Only the HAL
        projects include a standalone board build.
      </p>
      <a
        className="docLink"
        href="https://www.st.com/en/microcontrollers-microprocessors/stm32f103c8.html"
        target="_blank"
        rel="noreferrer"
      >
        ST device documentation <ExternalLink size={14} />
      </a>
    </>
  )
}

export function Drawer({
  page,
  open,
  close,
  select,
  project,
  frame,
  hal,
  sensors,
  wiring,
  update,
  done,
  finish,
  index,
  pin,
  choosePin,
  inspect,
  restore,
  startDrop,
}) {
  const [lesson, setLesson] = useState(lessons.find((l) => l.id === project.id))
  const ref = useRef()
  function go(l) {
    if (l?.id.startsWith('c-')) {
      select(l)
      return
    }
    setLesson(l)
    open(l ? 'lesson' : 'lessons')
  }
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    ref.current.querySelector('.drawerBody').scrollTop = 0
  }, [page, lesson])
  const back = { pin: 'board', lesson: 'lessons', sensor: 'sensors' }[page]
  const headings = {
    lesson: 'All lessons',
    lessons: 'Lessons',
    reference: 'Reference',
    board: 'Board details',
    sensors: 'Sensor library',
    sensor: 'Sensor library',
    wiring: 'Connections',
    pin: 'Board and pinout',
    restore: 'Reset lesson',
  }
  return (
    <dialog
      ref={ref}
      className="drawer"
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="drawerTop">
        {back ? (
          <button onClick={() => open(back)}>
            <ChevronLeft size={17} />
            {headings[page]}
          </button>
        ) : (
          <span>{headings[page]}</span>
        )}
        <button aria-label="Close" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="drawerBody">
        {page === 'lessons' && <LessonList {...{ project, done, go }} />}
        {page === 'lesson' && lesson && (
          <Guide key={lesson.id} {...{ lesson, project, go, select, finish, done, close }} />
        )}
        {page === 'sensors' && <Sensors {...{ sensors, update, inspect, close, wiring, startDrop }} />}
        {page === 'sensor' && (
          <Inspect hal={hal} i={index} {...{ sensors, go, update, close, wiring, open }} />
        )}
        {page === 'reference' && <Reference open={open} hal={hal} />}
        {page === 'board' && <BoardInfo selectPin={choosePin} frame={frame} />}
        {page === 'wiring' && <Wiring {...{ sensors, wiring, open }} selectPin={choosePin} />}
        {page === 'pin' && <Pin {...{ pin, frame, sensors, hal, wiring, open }} />}
        {page === 'restore' && (
          <>
            <h2>Restore original code?</h2>
            <p>
              This replaces your edits, sensor connections and breakpoints for {project.title}. Your quiz
              progress will stay saved.
            </p>
            <button className="wide gold" onClick={restore}>
              <RotateCcw size={16} />
              Restore lesson
            </button>
            <button className="wide space" onClick={close}>
              Cancel
            </button>
          </>
        )}
      </div>
    </dialog>
  )
}
