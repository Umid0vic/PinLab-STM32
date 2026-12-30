import React, { useRef, useSyncExternalStore } from 'react'
import { Check, Minus, Moon, Plus, Sun } from 'lucide-react'

const settings = window.pinlabAppearance
const modes = ['Light', 'Dark', 'System']

export default function Appearance({ expanded, toggle }) {
  const { mode, theme, size } = useSyncExternalStore(settings.subscribe, settings.read)
  const trigger = useRef()
  const Icon = theme === 'dark' ? Moon : Sun

  return (
    <div
      className="menuAnchor appearance"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && expanded) trigger.current.focus()
      }}
      onBlur={(e) => {
        if (expanded && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) toggle()
      }}
    >
      <button
        ref={trigger}
        className="nav themeBtn"
        title="Appearance"
        aria-label="Appearance"
        aria-expanded={expanded}
        aria-controls={expanded ? 'appearance-options' : undefined}
        onClick={toggle}
      >
        <Icon size={19} />
      </button>
      {expanded && (
        <div
          className="pop themePop"
          id="appearance-options"
          role="group"
          aria-label="Appearance settings"
        >
          <strong>Appearance</strong>
          <div className="modes" role="group" aria-label="Theme">
            {modes.map((label) => {
              const value = label.toLowerCase()
              return (
                <button
                  key={value}
                  aria-pressed={mode === value}
                  onClick={() => settings.set({ mode: value })}
                >
                  <span className={'sample sample-' + value} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    {mode === value && <Check size={14} strokeWidth={3} />}
                  </span>
                  {label}
                </button>
              )
            })}
          </div>
          <div className="fontControls">
            <span>Editor text size</span>
            <div className="stepSize">
              <button
                aria-label="Decrease editor text size"
                disabled={size <= -2}
                onClick={() => settings.set({ size: size - 1 })}
              >
                <Minus size={16} />
              </button>
              <button
                aria-label="Reset editor text size"
                title="Reset editor text size"
                onClick={() => settings.set({ size: 0 })}
              >
                <span aria-live="polite">{size ? (size > 0 ? '+' : '') + size + ' px' : 'Default'}</span>
              </button>
              <button
                aria-label="Increase editor text size"
                disabled={size >= 6}
                onClick={() => settings.set({ size: size + 1 })}
              >
                <Plus size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
