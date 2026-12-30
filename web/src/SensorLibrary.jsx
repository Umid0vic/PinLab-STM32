import React, { useEffect, useRef, useState } from 'react'
import { ChevronRight, GripVertical, Plus } from 'lucide-react'
import { catalog, freePin, attach } from './hardware'

export function Sensors({ sensors, update, inspect, close, wiring, startDrop }) {
  const pointer = useRef()
  const cancel = useRef()
  const suppressClick = useRef(false)
  const [outside, setOutside] = useState('')
  useEffect(() => () => cancel.current?.(), [])
  function drag(e, part) {
    suppressClick.current = false
    // The card stays scrollable on phones. Its grip reserves the touch gesture.
    if (
      !part ||
      !e.isPrimary ||
      e.button !== 0 ||
      (e.pointerType === 'touch' && !e.target.closest('.partGrip'))
    )
      return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointer.current = { part, id: e.pointerId, x: e.clientX, y: e.clientY }
  }
  function move(e) {
    const p = pointer.current
    if (!p || p.id !== e.pointerId) return
    if (!p.active && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return
    p.active = true
    const card = e.currentTarget
    const dialog = card.closest('dialog')
    dialog.classList.add('placing')
    const inside = startDrop('move', p.part, e)
    setOutside(inside ? '' : catalog[p.part.kind].name)
    cancel.current = () => {
      startDrop('cancel')
      dialog.classList.remove('placing')
    }
  }
  function finish(e, drop) {
    const p = pointer.current
    if (!p || p.id !== e.pointerId) return
    pointer.current = null
    if (!p.active) return
    // A pointer capture also generates a click. Ignore that click after a drag.
    suppressClick.current = true
    if (drop && startDrop('drop', p.part, e)) {
      cancel.current = null
      e.currentTarget.closest('dialog').classList.remove('placing')
      close()
      return
    }
    cancel.current?.()
    cancel.current = null
    setOutside('')
  }
  return (
    <>
      <h2>Add sensor</h2>
      <p>
        Drag a sensor by its grip onto the canvas or tap to add it.{' '}
        {wiring.manual
          ? 'Manual mode leaves new terminals open for you to wire.'
          : 'Auto mode connects the wires for you.'}
      </p>
      {outside && <div className="dropHint">Move {outside} onto the board area</div>}
      <div className="items">
        {Object.entries(catalog).map(([kind, c]) => {
          const i = sensors.findIndex((s) => s.kind === kind),
            pin = freePin(sensors, kind),
            Icon = c.icon
          const part = pin && attach(kind, pin)
          return (
            <button
              key={kind}
              data-add={kind}
              disabled={!pin && i < 0}
              onPointerDown={(e) => drag(e, part)}
              onPointerMove={move}
              onPointerUp={(e) => finish(e, true)}
              onLostPointerCapture={(e) => finish(e, false)}
              onClick={(e) => {
                if (e.detail && suppressClick.current) return
                if (i >= 0) inspect(i)
                else {
                  update([...sensors, part])
                  close()
                }
              }}
            >
              <span className="num">
                <Icon size={20} />
              </span>
              <span>
                {c.name}
                <small>{c.detail}</small>
                <small className="pinText">
                  {i >= 0
                    ? wiring.manual
                      ? 'On canvas · ' + wiring.devices[i].pin
                      : 'Connected to ' + sensors[i].pin
                    : pin
                      ? (wiring.manual ? 'Suggested · ' : '') + pin
                      : c.pin === 'PA0'
                        ? 'Both analog slots in use'
                        : 'PB6 and PB7 in use · disconnect ' +
                          (kind === 'tmp102' ? 'HC-SR04' : 'TMP102')}
                </small>
              </span>
              {i >= 0 ? (
                <ChevronRight size={17} />
              ) : pin ? (
                <span className="partGrip" title={'Drag ' + c.name + ' to the canvas'}>
                  <GripVertical size={19} />
                </span>
              ) : (
                <Plus size={17} />
              )}
            </button>
          )
        })}
      </div>
      <h3>How wiring works</h3>
      <p>
        Auto assigns the two analog inputs to PA0 and PA3. In Manual, move a signal to another ADC pin
        and update your C code to read it. The TMP102 and HC-SR04 share PB6 and PB7, so choose one at a
        time. The MCP3008 uses PA4 through PA7.
      </p>
    </>
  )
}
