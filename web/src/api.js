// Every simulator request goes to the dedicated local worker.
let worker
let nextId = 0
const pending = new Map()

function resetWorker(error) {
  worker?.terminate()
  worker = undefined
  for (const { reject, timer } of pending.values()) {
    clearTimeout(timer)
    reject(error)
  }
  pending.clear()
}
function browserWorker() {
  if (worker) return worker
  worker = new Worker('/browser/worker.mjs', { type: 'module' })
  worker.onmessage = ({ data }) => {
    const request = pending.get(data.id)
    if (!request) return
    pending.delete(data.id)
    clearTimeout(request.timer)
    request.resolve(new Response(data.status === 204 ? null : data.bytes, {
      status: data.status,
      headers: { 'Content-Type': data.contentType },
    }))
    if (data.fatal) resetWorker(Error('The browser emulator stopped. Run the program again.'))
  }
  worker.onerror = (event) => resetWorker(Error(event.message || 'The browser simulator could not start.'))
  return worker
}
export async function apiFetch(path, options = {}) {
  const data = options.body instanceof Blob
    ? new Uint8Array(await options.body.arrayBuffer())
    : new TextEncoder().encode(options.body ?? '')
  const instance = browserWorker()
  const id = ++nextId
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resetWorker(Error('The browser simulator timed out. Run the program again.')), 120000)
    pending.set(id, { resolve, reject, timer })
    instance.postMessage({ id, path, method: options.method || 'GET', data }, [data.buffer])
  })
}
