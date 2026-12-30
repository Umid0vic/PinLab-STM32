import { useMemo, useState } from 'react'
import { attach } from './hardware'
import { defaultLinks, inspectWiring, pins } from './wiring'

const fresh = () => ({ manual: false, positions: {} })
const released = (s) => (s.kind === 'button' ? { ...s, value: false } : s)

// Store layout and connections independently from the C source. Automatic
// routing is derived, so trying Auto never erases a manual wiring exercise.
export function useWiring(snapshot, initial) {
  const [sensors, setSensors] = useState(() => (snapshot.sensors ?? initial).map(released))
  const [state, set] = useState(() => snapshot.wiring ?? fresh())
  const [history, remember] = useState([])
  const { manual, positions } = state
  const defaults = useMemo(() => defaultLinks(sensors), [sensors])
  const links = manual ? state.links : defaults
  const devices = useMemo(() => inspectWiring(sensors, links), [sensors, links])

  function commit(next, parts = sensors) {
    remember((h) => [...h.slice(-29), { state, sensors }])
    set(next)
    setSensors(parts)
  }
  function undo() {
    const entry = history.at(-1)
    if (!entry) return
    remember((h) => h.slice(0, -1))
    set(entry.state)
    setSensors(entry.sensors.map((s) => sensors.find((d) => d.kind === s.kind) ?? released(s)))
  }
  function toggle() {
    set({ ...state, manual: !manual, links: state.links ?? defaults })
    remember([])
  }
  function update(parts, placement) {
    const next = { ...positions }
    const saved = state.links && { ...state.links }
    for (const { kind } of sensors) {
      if (parts.some((s) => s.kind === kind)) continue
      if (saved) delete saved[kind]
      delete next[kind]
    }
    const added = parts.find((p) => !sensors.some((s) => s.kind === p.kind))
    if (added && saved) saved[added.kind] = manual ? {} : defaultLinks([added])[added.kind]
    if (added && placement) next[added.kind] = placement
    commit({ ...state, links: saved, positions: next }, parts)
  }
  function connect(kind, label, id) {
    if (!manual || (links[kind]?.[label] || '') === id) return
    commit({ ...state, links: { ...links, [kind]: { ...links[kind], [label]: id } } })
  }
  function restore(parts) {
    set(fresh())
    setSensors(parts)
    remember([])
  }
  const led = devices.at(-1)
  return {
    state,
    sensors,
    devices,
    pins,
    manual,
    positions,
    ledPin: led.ready ? led.pin : null,
    connect,
    toggle,
    update,
    undo,
    canUndo: history.length > 0,
    restore,
    auto: () => commit({ ...state, links: defaults }),
    clear: () => commit({ ...state, links: {} }),
    arrange: () => commit({ ...state, positions: {} }),
    move: (kind, point) => commit({ ...state, positions: { ...positions, [kind]: point } }),
    resetInputs: () => setSensors(sensors.map((s) => attach(s.kind, s.pin))),
    change: (index, value) =>
      setSensors((list) => list.map((s, i) => (i === index ? { ...s, value } : s))),
  }
}
