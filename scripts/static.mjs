import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.wasm': 'application/wasm', '.gz': 'application/gzip',
  '.zip': 'application/zip', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
}

export function staticFiles(directory) {
  const root = path.resolve(directory)
  return async (request, response) => {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405).end()
      return
    }
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname)
      let filename = path.resolve(root, '.' + pathname)
      const relative = path.relative(root, filename)
      if (relative.startsWith('..') || path.isAbsolute(relative)) throw Error('Invalid asset path')
      if ((await stat(filename)).isDirectory()) filename = path.join(filename, 'index.html')
      const info = await stat(filename)
      if (!info.isFile()) throw Error('Asset not found')
      response.writeHead(200, {
        'Content-Type': types[path.extname(filename)] || 'application/octet-stream',
        'Content-Length': info.size,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      if (request.method === 'HEAD') response.end()
      else createReadStream(filename).pipe(response)
    } catch {
      response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Asset not found')
    }
  }
}
