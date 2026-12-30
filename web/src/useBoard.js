import { apiFetch, browserMode } from './api'
import { useEffect, useRef, useState } from 'react'
import { usePower } from './useBreadboard'
import { signals, ledLevel } from './wiring'

async function post(path, payload) {
  const res = await apiFetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.headers.get('Content-Type')?.includes('application/json'))
    throw Error(browserMode ? 'Browser simulator unavailable. Run the program again.' : 'Simulator service unavailable. Restart the server and try again.')
  const body = await res.json()
  if (!res.ok)
    throw Error(
      typeof body.detail === 'string' ? body.detail : 'Check the C source and inputs, then try again.',
    )
  return body
}
function release(id) {
  if (id) apiFetch('/api/board/' + id, { method: 'DELETE', keepalive: true }).catch(() => {})
}
function append(data, text, times, clock) {
  const rows = data.slice()
  if (rows.length) rows[rows.length - 1] = { ...rows.at(-1) }
  let stamp = 0
  for (const [i, t] of text.replaceAll('\r', '').split('\n').entries()) {
    const last = rows.at(-1)
    const time = (t ? times?.[stamp++] : null) ?? clock
    if (i === 0 && last && !last.complete && !last.text) last.time = time
    if (i === 0 && last && !last.complete) last.text = (last.text + t).slice(-4096)
    else {
      if (last) last.complete = true
      rows.push({ time, text: t.slice(-4096) })
    }
  }
  return rows.slice(-401)
}
export function useBoard({ source, wiring, bread, markers, initialRun, showPanel, files, image }) {
  const [phase, setPhase] = useState('Ready')
  const [frame, setFrame] = useState(null)
  const power = usePower(bread.active, frame, phase, bread.resetId)
  const [logs, setLogs] = useState([])
  const [events, setEvents] = useState([])
  const [diagnostic, setDiag] = useState('')
  const [samples, setSamples] = useState([])
  const ref = useRef({ id: null, timer: null, gen: 0, run: false, rx: '', busy: false })
  const b = ref.current
  const latest = useRef()
  latest.current = { source, wiring, power, parts: bread.active, markers, showPanel, files, image }
  const { sensors, devices } = wiring
  const button = devices.find((d) => d.kind === 'button')
  // Latch short button taps until the next sample, even over a slower connection.
  useEffect(() => {
    if (!button?.ready || b.pendingTap !== button.pin) b.pendingTap = null
    if (b.run && button?.ready && sensors.some((s) => s.kind === 'button' && s.value))
      b.pendingTap = button.pin
  }, [sensors, button])
  function stop() {
    b.pendingTap = false
    ++b.gen
    b.run = false
    b.busy = false
    b.rx = ''
    clearTimeout(b.timer)
    release(b.id)
    b.id = null
    b.digest = null
    b.size = 0
  }
  function reset() {
    stop()
    setPhase('Ready')
    setFrame(null)
    setDiag('')
    setEvents([])
    setSamples([])
    setLogs([])
  }
  function pause() {
    b.run = false
    clearTimeout(b.timer)
    setPhase('Paused')
  }
  function error(e) {
    b.run = false
    b.busy = false
    setDiag(e.message)
    setPhase('Error')
    latest.current.showPanel('serial')
  }
  async function pulse(gen, delta) {
    if (gen !== b.gen || b.busy) return
    if (delta == null && document.hidden) {
      b.last = performance.now()
      b.timer = setTimeout(() => pulse(gen), 600)
      return
    }
    const now = performance.now(),
      ms = delta ?? Math.max(1, Math.min(500, Math.round(now - b.last)))
    b.last = now
    const circuit = latest.current.wiring
    const net = latest.current.power
    const lamp = latest.current.parts?.find((p) => p.kind === 'led')
    const values = net
      ? { patches: net.patches, adc: net.patches.PA0 ?? 0, adc3: net.patches.PA3 ?? 0 }
      : signals(circuit.sensors, circuit, b.pendingTap)
    b.pendingTap = false
    const rx = b.rx.slice(0, 256)
    b.rx = b.rx.slice(256)
    b.busy = true
    try {
      const data = await post('board/' + b.id, {
        ms,
        inputs: { ...values, breakpoints: latest.current.markers.slice(0, 128), rx },
      })
      if (gen !== b.gen) return
      b.busy = false
      setFrame(data)
      if (data.bus?.length) setEvents((e) => [...e, ...data.bus].slice(-400))
      if (data.serial) setLogs((rows) => append(rows, data.serial, data.serialTimes, data.time))
      setSamples((a) => [
        ...a.slice(-299),
        {
          ...values,
          t: data.time,
          bread: !!net,
          led: net
            ? Math.round(net.readings[lamp?.id]?.brightness ?? 0)
            : ledLevel(data, circuit.ledPin),
          ledPin: net ? (lamp?.id ?? '—') : circuit.ledPin,
          buttonPin: circuit.devices.find((d) => d.kind === 'button')?.pin,
          motionPin: circuit.devices.find((d) => d.kind === 'motion')?.pin,
        },
      ])
      if (data.error) error(Error(data.error))
      else if (data.stopped) {
        b.run = false
        setPhase('Finished')
      } else if (data.break) {
        pause()
        latest.current.showPanel('registers')
      } else if (b.run)
        b.timer = setTimeout(() => pulse(gen), Math.max(15, 100 - (performance.now() - now)))
      else setPhase('Paused')
    } catch (e) {
      if (gen === b.gen) error(e)
    }
  }
  async function run(mode = 'run', force = false) {
    if (mode === 'run' && b.run && !force) {
      pause()
      return
    }
    const step = mode === 'step'
    if (!force && phase === 'Paused' && b.id && b.code === latest.current.source) {
      if (b.busy && step) return
      b.run = !step
      setPhase(step ? 'Paused' : 'Running')
      b.last = performance.now()
      if (step) latest.current.showPanel('registers')
      pulse(b.gen, step ? -1 : 1)
      return
    }
    reset()
    const gen = b.gen
    b.code = latest.current.source
    setPhase('Building')
    try {
      const built = await post(
        'build',
        latest.current.image
          ? { image: latest.current.image }
          : { source: b.code, files: latest.current.files },
      )
      if (gen !== b.gen) {
        release(built.id)
        return
      }
      b.id = built.id
      b.digest = built.digest
      b.size = built.size
      b.run = !step
      setDiag(built.warnings)
      setPhase(step ? 'Paused' : 'Running')
      if (step) latest.current.showPanel('registers')
      b.last = performance.now()
      pulse(gen, step ? 0 : 1)
    } catch (e) {
      if (gen === b.gen) error(e)
    }
  }
  useEffect(() => {
    if (initialRun) run()
    const end = () => stop()
    window.addEventListener('beforeunload', end)
    return () => {
      stop()
      window.removeEventListener('beforeunload', end)
    }
  }, [])
  return {
    phase,
    frame,
    power,
    logs,
    events,
    clearEvents: () => setEvents([]),
    samples,
    diagnostic,
    id: b.id,
    digest: b.digest,
    size: b.size,
    run,
    pause,
    reset,
    send: (t) => {
      b.rx = (b.rx + t + '\n').slice(-1024)
    },
    clear: () => {
      setLogs([])
      setDiag('')
    },
    edit: () => {
      if (
        b.run ||
        phase === 'Building' ||
        phase === 'Paused' ||
        phase === 'Error' ||
        phase === 'Finished'
      ) {
        stop()
        setPhase('Ready')
        setFrame(null)
        setDiag('')
        setEvents([])
        setLogs([])
        setSamples([])
      }
    },
  }
}
