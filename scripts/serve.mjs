import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { staticFiles } from './static.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const { values } = parseArgs({ options: {
  port: { type: 'string', default: '3000' },
  directory: { type: 'string' }, open: { type: 'boolean' }, build: { type: 'boolean' },
} })
const directory = values.directory ? path.resolve(values.directory) : path.join(root, 'web/dist-browser')
if (!values.directory && (values.build || !existsSync(path.join(directory, 'browser/worker.mjs')))) {
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const result = spawnSync(command, ['run', 'build'], {
    cwd: root, stdio: 'inherit', shell: process.platform === 'win32',
  })
  if (result.status !== 0) process.exit(1)
}
const port = Number(values.port)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port.')
const url = `http://127.0.0.1:${port}/`
const server = createServer(staticFiles(directory))
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use.` : error.message)
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  console.log(`PinLab is ready at ${url} — press Ctrl+C to stop.`)
  if (values.open) {
    const [command, args] = process.platform === 'darwin' ? ['open', [url]] :
      process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] :
        ['xdg-open', [url]]
    const browser = spawn(command, args, { stdio: 'ignore', detached: true })
    browser.on('error', () => console.log(`Open ${url} in your browser.`))
    browser.unref()
  }
})
