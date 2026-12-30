import { apiFetch } from './api'
// The original archive is retained in this browser for round-trip exports.
// Project contents are uploaded only for inspection, builds and ZIP downloads.
export async function library(op, arg) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('pinlab-cube', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('projects', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction('projects', ['put', 'delete'].includes(op) ? 'readwrite' : 'readonly')
      const store = t.objectStore('projects')
      const req = op === 'list' ? store.openCursor() : store[op](arg)
      const list = []
      if (op === 'list')
        req.onsuccess = () => {
          const cursor = req.result
          if (!cursor) return
          const { id, title, projectType, updated } = cursor.value
          list.push({ id, title, projectType, updated })
          cursor.continue()
        }
      t.oncomplete = () =>
        resolve(op === 'list' ? list.sort((a, b) => b.updated - a.updated) : req.result)
      t.onabort = t.onerror = () => reject(t.error)
    })
  } finally {
    db.close()
  }
}

async function checked(response) {
  if (response.ok) return response
  const cause = await response.json().catch(() => ({}))
  throw Error(
    typeof cause.detail === 'string'
      ? cause.detail
      : 'Could not open this file. Check its format and size.',
  )
}

export async function inspect(file) {
  const kind = file.name.split('.').at(-1).toLowerCase()
  if (!['zip', 'ioc', 'bin', 'hex', 'elf'].includes(kind))
    throw Error('Choose a ZIP, IOC, ELF, BIN or HEX file.')
  if (!file.size || file.size > 16 * 1024 * 1024) throw Error('Choose a non-empty file of up to 16 MiB.')
  const r = await checked(
    await apiFetch('/api/cube/import?kind=' + kind, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    }),
  )
  const data = await r.json()
  return {
    ...data,
    title: data.name || file.name,
    sensor: 'none',
    source: data.source || '',
    id: 'cube-' + Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) => x.toString(16)).join(''),
    archive: kind === 'zip' ? file : null,
    originalName: file.name,
    updated: Date.now(),
  }
}

export function saveBlob(name, blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

export async function exportCube(source, files, archive) {
  const metadata = new TextEncoder().encode(JSON.stringify({ source, files }))
  const header = new DataView(new ArrayBuffer(4))
  header.setUint32(0, metadata.byteLength, true)
  const data = new Blob([header.buffer, metadata, archive || ''], { type: 'application/octet-stream' })
  const response = await checked(await apiFetch('/api/cube/export', { method: 'POST', body: data }))
  if (!response.headers.get('Content-Type')?.includes('application/zip'))
    throw Error('Project export is unavailable.')
  saveBlob('PinLab-CubeIDE.zip', await response.blob())
}

export async function downloadKit(id) {
  const r = await checked(await apiFetch('/api/flash-kit/' + id))
  if (!r.headers.get('Content-Type')?.includes('application/zip'))
    throw Error('Restart the board to prepare the flash kit.')
  saveBlob('BluePill-flash.zip', await r.blob())
}
