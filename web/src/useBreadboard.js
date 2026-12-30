import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { simulate } from './breadboard.js'

export function useBreadboard(saved, project) {
  const [enabled, setEnabled] = useState(!!project.bread || !!saved?.enabled)
  const [parts, setParts] = useState(saved?.parts ?? project.example?.parts ?? [])
  const [pressed, press] = useState(null)
  const [history, setHistory] = useState({ past: [], future: [] })
  const [resetId, resetPower] = useState(0)
  const { past, future } = history
  // Momentary actions change electrical inputs, never the saved layout or undo stack.
  const active = useMemo(
    () =>
      !enabled ? null : pressed ? parts.map((p) => (p.id === pressed ? { ...p, value: 1 } : p)) : parts,
    [parts, enabled, pressed],
  )
  function commit(next, merge = false) {
    if (!merge) setHistory({ past: [...past.slice(-49), parts], future: [] })
    setParts(next)
  }
  function undo() {
    if (!past.length) return
    setHistory({ past: past.slice(0, -1), future: [parts, ...future] })
    setParts(past.at(-1))
  }
  function redo() {
    if (!future.length) return
    setHistory({ past: [...past, parts], future: future.slice(1) })
    setParts(future[0])
  }
  function restore() {
    setParts(project.example?.parts ?? [])
    setEnabled(!!project.bread)
    setHistory({ past: [], future: [] })
    press(null)
    resetPower((n) => n + 1)
  }
  return {
    enabled,
    setEnabled,
    parts,
    active,
    commit,
    undo,
    redo,
    canUndo: !!past.length,
    canRedo: !!future.length,
    restore,
    press,
    pressed,
    resetId,
    discharge: () => resetPower((n) => n + 1),
  }
}

// Tie capacitor integration to simulated time when firmware is running. Before
// Run, the bench rails are powered and RC circuits can be tested on their own.
export function usePower(parts, frame, phase, resetId) {
  const [memory, saveMemory] = useState({})
  const last = useRef()
  const storage = parts?.some((p) => p.kind === 'capacitor')
  useLayoutEffect(() => {
    saveMemory({})
    last.current = null
  }, [resetId, !!parts])
  // Part numbers are reused. Removing a capacitor also removes its charge.
  useLayoutEffect(() => {
    saveMemory((m) => {
      const ids = Object.keys(m)
      if (!ids.length) return m
      const live = parts?.filter((p) => p.kind === 'capacitor').map((p) => p.id) ?? []
      if (ids.every((id) => live.includes(id))) return m
      return Object.fromEntries(ids.filter((id) => live.includes(id)).map((id) => [id, m[id]]))
    })
  }, [parts])
  useLayoutEffect(() => {
    if (!storage) {
      last.current = null
      return
    }
    const prev = last.current
    last.current = { frame, parts }
    if (!prev?.frame || !frame || prev.frame === frame) return
    const elapsed = (frame.time - prev.frame.time) / 1000
    if (elapsed > 0) saveMemory((m) => simulate(prev.parts, prev.frame, m, elapsed).memory)
  }, [frame, parts, storage])
  useEffect(() => {
    if (!storage || phase !== 'Ready') return
    let now = performance.now()
    const timer = setInterval(() => {
      const stamp = performance.now()
      const elapsed = Math.min(0.5, (stamp - now) / 1000)
      now = stamp
      if (!document.hidden) saveMemory((m) => simulate(parts, null, m, elapsed).memory)
    }, 60)
    return () => clearInterval(timer)
  }, [parts, phase, storage])
  return useMemo(() => parts && simulate(parts, frame, memory, 0), [parts, frame, memory])
}
