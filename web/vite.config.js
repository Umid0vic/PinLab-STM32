import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { staticFiles } from '../scripts/static.mjs'

function bloodModel() {
  const source = new URL('../engine/blood/peripherals.wasm', import.meta.url)
  return {
    name: 'pinlab-blood-model',
    configureServer(server) {
      const serve = staticFiles(fileURLToPath(new URL('.browser-assets/', import.meta.url)))
      server.middlewares.use((request, response, next) => {
        if (/^\/(browser|compiler|blood)\//.test(request.url)) serve(request, response)
        else next()
      })
      server.middlewares.use('/blood-model.wasm', (request, response) => {
        response.setHeader('Content-Type', 'application/wasm')
        response.end(readFileSync(source))
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'blood-model.wasm', source: readFileSync(source) })
    },
  }
}
export default defineConfig({
  plugins: [react(), bloodModel()],
  server: { host: '127.0.0.1' },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'editor', test: /node_modules\/(?:@codemirror|@lezer)\// },
            { name: 'lessons', test: /src\/(?:cLessons|halLessons|lessons)\.js$/ },
          ],
        },
      },
    },
  },
})
