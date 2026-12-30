// Apply the saved palette before the app bundle loads, including on slow connections.
// Served from this origin so no inline scripts are necessary.
;(() => {
  const key = 'pinlab.v1.appearance'
  const scheme = window.matchMedia('(prefers-color-scheme: dark)')
  const listeners = new Set()
  let snapshot

  function apply({ mode = 'system', size = 0 } = {}) {
    if (!['system', 'light', 'dark'].includes(mode)) mode = 'system'
    if (!Number.isInteger(size) || size < -2 || size > 6) size = 0
    const theme = mode === 'system' ? (scheme.matches ? 'dark' : 'light') : mode
    snapshot = { mode, theme, size }
    const root = document.documentElement
    root.dataset.theme = theme
    root.style.colorScheme = theme
    root.style.setProperty('--code-adjust', size + 'px')
    document.querySelector('meta[name=theme-color]').content = theme === 'dark' ? '#172447' : '#ffffff'
    listeners.forEach((notify) => notify())
  }

  function restore() {
    try {
      apply(JSON.parse(localStorage.getItem(key)) || {})
    } catch {
      apply()
    }
  }

  restore()
  scheme.addEventListener('change', () => {
    if (snapshot.mode === 'system') apply(snapshot)
  })
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) restore()
  })
  window.pinlabAppearance = {
    read: () => snapshot,
    subscribe(notify) {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    set(changes) {
      apply({ ...snapshot, ...changes })
      const { mode, size } = snapshot
      try {
        localStorage.setItem(key, JSON.stringify({ mode, size }))
      } catch {
        // Keep the user's choice for the current page if storage is restricted.
      }
    },
  }
})()
